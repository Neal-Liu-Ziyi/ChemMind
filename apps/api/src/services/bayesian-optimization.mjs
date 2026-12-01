import {DEFAULT_PYTHON_EXECUTABLE} from '@auto-r/agent';
import {validateBayesianInput, runBayesianOptimization} from '../../../../packages/modeling/src/bayesian-optimization.mjs';
import {digest, mcpError, validateRows} from './mcp-policy.mjs';

export const OPTIMIZATION_METHOD = 'gp-ei-v1';
const conditionFields = ['solvent', 'ligand', 'catalyst', 'temperature', 'time', 'base', 'additive', 'light', 'wavelength', 'catalystEquivalents', 'ligandEquivalents', 'baseEquivalents', 'additiveEquivalents', 'reactionScale', 'volume'];
const scalar = value => typeof value === 'number' ? value : String(value ?? '').trim();
const present = value => value !== null && value !== undefined && String(value).trim() !== '';
const natural = (a, b) => String(a).localeCompare(String(b), 'en', {numeric: true});
const substrates = row => [1, 2, 3].map(i => row[`substrate${i}Smiles`] || '').filter(Boolean).sort();
const completeStructures = row => substrates(row).length >= 2 && [1, 2, 3].every(i => !present(row[`substrate${i}Raw`]) || present(row[`substrate${i}Smiles`]));
const numeric = value => typeof value === 'number' && Number.isFinite(value) || typeof value === 'string' && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim()) && Number.isFinite(Number(value));
const source = row => ({sheet: row.sourceSheet, row: row.sourceRow, yieldCell: row.yieldCell});
const exclusion = (row, reason) => ({id: row.recordId, experimentId: row.experimentId, reason, source: source(row)});
const validYield = row => row.yieldStatus === 'recorded' && typeof row.yieldPercent === 'number' && Number.isFinite(row.yieldPercent) && row.yieldPercent >= 0 && row.yieldPercent <= 100;
const groupKey = row => [row.family || '', row.reactionSystem || '', row.section, row.plate, row.yieldMethod || 'source-unspecified', substrates(row)];
const groupId = row => digest(groupKey(row)).slice(0, 20);
const methodLimitations = [
  'Recommendations are untested conditions. Retrospective replay evaluates selection on archived measurements; it does not establish that historical experiments were selected by the platform.',
  'Optimization is restricted to one source cohort, fixed substrate set and measurement method. Unrecorded conditions remain unknown.',
  'Gaussian-process uncertainty is conditional on the encoded factors and model settings; it is not measured experimental variability.',
];

function verifyDataset(dataset) {
  if (!dataset || dataset.provenance?.kind !== 'experimental-results') throw mcpError('Select an imported experimental-results dataset.');
  validateRows(dataset.data);
  if (dataset.data.some(row => row.schemaVersion !== 'chemistry-final-v1' || !row.recordId || !row.identity || !row.sourceHash || !row.section || !row.plate)) throw mcpError('The experimental dataset is missing its normalized schema or source identifiers.');
  if (dataset.sha256 && digest(dataset.data) !== dataset.sha256) throw mcpError('The experimental dataset content no longer matches its saved hash.', 409);
}

/** A cohort is defined before response filtering. Missing reagents are never encoded as "none". */
export function optimizationCatalogue(dataset) {
  verifyDataset(dataset);
  const buckets = new Map(), globalExcluded = [], identityCounts = new Map(), recordCounts = new Map();
  for (const row of dataset.data) {
    identityCounts.set(row.identity, (identityCounts.get(row.identity) || 0) + 1);
    recordCounts.set(row.recordId, (recordCounts.get(row.recordId) || 0) + 1);
  }
  for (const row of dataset.data) {
    if (!completeStructures(row)) { globalExcluded.push(exclusion(row, 'The complete fixed substrate structures are not available.')); continue; }
    const key = groupId(row);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(row);
  }
  const groups = [...buckets].map(([id, allRows]) => {
    const template = allRows[0], excluded = [], blockers = [], warnings = [];
    const recordedFields = conditionFields.filter(name => allRows.some(row => present(row[name])));
    const fields = recordedFields.map(name => {
      const values = allRows.filter(row => present(row[name])).map(row => scalar(row[name]));
      const type = ['solvent', 'ligand', 'catalyst', 'base', 'additive', 'light'].includes(name) || !values.every(numeric) ? 'categorical' : 'numeric';
      const convert = value => type === 'numeric' ? Number(value) : String(value).trim();
      return {name, type, levels: [...new Set(values.map(convert))].sort(type === 'numeric' ? (a, b) => a - b : natural)};
    });
    const factors = fields.filter(field => field.levels.length > 1);
    const fixedConditions = Object.fromEntries(fields.filter(field => field.levels.length === 1).map(field => [field.name, field.levels[0]]));
    const unknown = conditionFields.filter(name => !recordedFields.includes(name));
    if (allRows.some(row => present(row.conditionCode))) warnings.push('Source condition codes are retained as identifiers, not interpreted as physical factors. Unspecified recipe differences remain unknown.');
    if (unknown.length) warnings.push(`Unrecorded conditions: ${unknown.join(', ')}. Their equality has not been established.`);
    if ((template.yieldMethod || 'source-unspecified') === 'source-unspecified') warnings.push('The source does not identify the yield measurement method. Verify comparability before interpreting optimization results.');
    let rows = [];
    for (const row of allRows) {
      if (row.duplicateStatus || identityCounts.get(row.identity) > 1 || recordCounts.get(row.recordId) > 1) { excluded.push(exclusion(row, 'Duplicate experiment identity; resolve the source records before optimization.')); continue; }
      if (!validYield(row)) { excluded.push(exclusion(row, 'Yield is missing, uncertain or outside 0–100%.')); continue; }
      const missing = recordedFields.filter(name => !present(row[name]));
      if (missing.length) { excluded.push(exclusion(row, `Missing recorded condition values: ${missing.join(', ')}.`)); continue; }
      const values = Object.fromEntries(factors.map(field => [field.name, field.type === 'numeric' ? Number(row[field.name]) : String(row[field.name]).trim()]));
      rows.push({id: row.recordId, experimentId: row.experimentId, values, value: row.yieldPercent, source: source(row)});
    }
    const featureCounts = new Map();
    for (const row of rows) { const key = digest(row.values); featureCounts.set(key, (featureCounts.get(key) || 0) + 1); }
    rows = rows.filter(row => {
      if (featureCounts.get(digest(row.values)) === 1) return true;
      excluded.push({id: row.id, experimentId: row.experimentId, source: row.source, reason: 'Several records have the same encoded conditions. No replicate averaging or best-yield selection was applied.'});
      return false;
    }).sort((a, b) => natural(a.experimentId, b.experimentId) || natural(a.id, b.id));
    if (!factors.length) blockers.push('No varying recorded condition can be optimized in this cohort.');
    if (rows.length < 2) blockers.push('At least two distinct, fully specified measured conditions are required.');
    return {id, label: `${template.substrateGroup || id.slice(0, 6)} · ${template.plate} · ${rows.length} measured conditions`, substrateGroup: template.substrateGroup || '', plate: template.plate, section: template.section, family: template.family, yieldMethod: template.yieldMethod || 'source-unspecified', count: rows.length, totalCount: allRows.length, factors, rows, excluded, substrates: substrates(template), fixedConditions, blockers, warnings, sourceGroupHash: digest({key: groupKey(template), rows: allRows})};
  }).sort((a, b) => a.blockers.length - b.blockers.length || b.count - a.count || natural(a.label, b.label));
  return {dataset: {id: dataset.id, name: dataset.name, sha256: dataset.sha256 || digest(dataset.data)}, method: OPTIMIZATION_METHOD, groups, excluded: globalExcluded, limitations: methodLimitations};
}

function validateParameters(parameters) {
  if (!parameters || Array.isArray(parameters) || typeof parameters !== 'object') throw mcpError('Optimization parameters are required.');
  const allowed = ['groupId', 'mode', 'factors', 'candidates', 'batchSize', 'initialSize', 'repeats', 'seed', 'budget', 'noise', 'lengthScale', 'exploration'];
  if (Object.keys(parameters).some(key => !allowed.includes(key))) throw mcpError('Unknown optimization parameter. Only the documented model settings are accepted.');
  if (typeof parameters.groupId !== 'string' || !['replay', 'recommend'].includes(parameters.mode)) throw mcpError('Select a condition cohort and either recommend or replay mode.');
  if (parameters.mode === 'recommend' && !Array.isArray(parameters.candidates)) throw mcpError('Recommendation requires an explicit candidate list, which may be empty when the design is exhausted.');
  if (parameters.mode === 'replay' && parameters.candidates !== undefined && (!Array.isArray(parameters.candidates) || parameters.candidates.length)) throw mcpError('Replay uses only the archived measured cohort; it does not accept a new candidate list.');
}

export function prepareOptimization(dataset, parameters) {
  validateParameters(parameters);
  const catalogue = optimizationCatalogue(dataset), group = catalogue.groups.find(item => item.id === parameters.groupId);
  if (!group) throw mcpError('The selected condition cohort does not belong to this dataset.', 404);
  if (group.blockers.length) throw mcpError(group.blockers.join(' '));
  const names = group.factors.map(factor => factor.name);
  if (parameters.factors !== undefined && (!Array.isArray(parameters.factors) || parameters.factors.length !== names.length || new Set(parameters.factors).size !== names.length || parameters.factors.some(name => !names.includes(name)))) throw mcpError(`All varying recorded conditions must be encoded: ${names.join(', ')}. Do not omit a confounding condition.`);
  const candidateIds = new Set();
  for (const candidate of parameters.candidates || []) {
    if (!candidate || Array.isArray(candidate) || typeof candidate !== 'object' || Object.keys(candidate).some(key => !['id', 'values'].includes(key)) || typeof candidate.id !== 'string' || !candidate.id.trim() || !candidate.values || typeof candidate.values !== 'object' || Array.isArray(candidate.values)) throw mcpError('Candidates must contain only an ID and factor values; measured or predicted yields cannot be supplied as candidate inputs.');
    if (candidateIds.has(candidate.id)) throw mcpError('Candidate IDs must be unique.');
    candidateIds.add(candidate.id);
    if (Object.keys(candidate.values).length !== names.length || names.some(name => !Object.hasOwn(candidate.values, name)) || Object.keys(candidate.values).some(name => !names.includes(name))) throw mcpError(`Each candidate must specify exactly these factors: ${names.join(', ')}.`);
  }
  const requested = {mode: parameters.mode, factors: group.factors.map(({name, type}) => ({name, type})), observations: group.rows.map(({id, values, value}) => ({id, values, value})), candidates: parameters.candidates || []};
  for (const key of ['batchSize', 'initialSize', 'repeats', 'seed', 'budget', 'noise', 'lengthScale', 'exploration']) if (parameters[key] !== undefined) requested[key] = parameters[key];
  let coreInput;
  try { coreInput = validateBayesianInput(requested); } catch (error) { throw mcpError(error.message, error.statusCode || 400); }
  const metadata = {datasetId: dataset.id, datasetHash: catalogue.dataset.sha256, groupId: group.id, groupLabel: group.label, sourceGroupHash: group.sourceGroupHash, sourceRecordIds: group.rows.map(row => row.id), sourceRows: group.rows.map(({id, experimentId, source: provenance}) => ({id, experimentId, source: provenance})), substrates: group.substrates, fixedConditions: group.fixedConditions, yieldMethod: group.yieldMethod, excluded: [...catalogue.excluded, ...group.excluded], warnings: group.warnings, limitations: catalogue.limitations};
  return {coreInput, metadata, bindingHash: digest({coreInput, metadata})};
}

export async function runPlatformOptimization(dataset, parameters, binding, {signal} = {}) {
  const prepared = prepareOptimization(dataset, parameters);
  if (prepared.bindingHash !== binding.bindingHash) throw mcpError('The optimization input or implementation changed after submission; submit a new run.', 409);
  let output;
  try { output = await runBayesianOptimization(prepared.coreInput, {python: process.env.AUTO_R_PYTHON_EXECUTABLE || DEFAULT_PYTHON_EXECUTABLE, signal}); }
  catch (error) { if (signal?.aborted) throw error; throw mcpError(error.message, error.statusCode || 500); }
  return {...output, ...prepared.metadata, excluded: [...prepared.metadata.excluded, ...(output.excluded || [])], bindingHash: prepared.bindingHash};
}

const csvCell = value => `"${String(value ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""')}"`;
const csv = (rows, fields) => '\ufeff' + [fields.map(csvCell).join(','), ...rows.map(row => fields.map(field => csvCell(typeof row[field] === 'object' && row[field] !== null ? JSON.stringify(row[field]) : row[field])).join(','))].join('\r\n');
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'}[char]));

export function optimizationCurveSvg(result) {
  const curves = result.replay?.curves || [], methods = [...new Set(curves.map(row => row.method))];
  const colors = ['#217a7c', '#c97743', '#536ba5', '#9672a6'], labels = {'gp-ei': 'GP–EI', random: 'Random', 'fixed-ascending': 'Fixed ascending', 'fixed-descending': 'Fixed descending'};
  const width = 900, height = 520, left = 80, right = 36, top = 75, bottom = 85, maxQuery = Math.max(1, ...curves.map(row => row.query));
  const x = query => left + (query - 1) / Math.max(1, maxQuery - 1) * (width - left - right), y = value => height - bottom - value / 100 * (height - top - bottom);
  const paths = methods.map((method, index) => {
    const points = curves.filter(row => row.method === method).sort((a, b) => a.query - b.query), line = points.map((point, i) => `${i ? 'L' : 'M'}${x(point.query).toFixed(2)} ${y(point.median).toFixed(2)}`).join(' ');
    const band = [...points.map(point => `${x(point.query)},${y(point.q25)}`), ...[...points].reverse().map(point => `${x(point.query)},${y(point.q75)}`)].join(' ');
    return `<polygon points="${band}" fill="${colors[index % colors.length]}" opacity="0.10"/><path d="${line}" fill="none" stroke="${colors[index % colors.length]}" stroke-width="2.6"/><rect x="${left + index * 200}" y="${height - 43}" width="22" height="3" fill="${colors[index % colors.length]}"/><text x="${left + index * 200 + 29}" y="${height - 36}" font-size="13">${escape(labels[method] || method)}</text>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="white"/><g font-family="Arial, sans-serif" fill="#263b45"><text x="${left}" y="28" font-size="19" font-weight="bold">Retrospective condition-selection replay</text><text x="${left}" y="50" font-size="12">${escape(result.groupLabel || 'Archived measured conditions')} · median and interquartile range across starts</text>${[0, 20, 40, 60, 80, 100].map(value => `<path d="M${left} ${y(value)}H${width - right}" stroke="#dfe5e8"/><text x="${left - 12}" y="${y(value) + 5}" text-anchor="end" font-size="12">${value}</text>`).join('')}<path d="M${left} ${top}V${height - bottom}H${width - right}" fill="none" stroke="#6c7b84"/>${[...new Set([1, Math.round(maxQuery / 4), Math.round(maxQuery / 2), Math.round(maxQuery * 3 / 4), maxQuery].filter(value => value > 0))].map(value => `<text x="${x(value)}" y="${height - bottom + 22}" text-anchor="middle" font-size="12">${value}</text>`).join('')}<text x="${(left + width - right) / 2}" y="${height - bottom + 44}" text-anchor="middle" font-size="14">Queried conditions (including initialization)</text><text transform="translate(22 ${(top + height - bottom) / 2}) rotate(-90)" text-anchor="middle" font-size="14">Best recorded yield (%)</text>${paths}</g></svg>`;
}

export function optimizationFiles(result) {
  const files = [{name: 'bayesian-optimization.json', mediaType: 'application/json', text: JSON.stringify(result, null, 2)}];
  if (result.mode === 'recommend') files.push({name: 'recommended-conditions.csv', mediaType: 'text/csv', text: csv(result.recommendations || [], ['rank', 'id', 'values', 'predictedMean', 'predictedStd', 'expectedImprovement'])});
  if (result.replay) files.push(
    {name: 'replay-traces.csv', mediaType: 'text/csv', text: csv(result.replay.traces, ['seed', 'method', 'query', 'id', 'value', 'best', 'phase'])},
    {name: 'replay-summary.csv', mediaType: 'text/csv', text: csv(result.replay.summary, ['method', 'runs', 'reachedBestCount', 'censoredCount', 'queriesToBest', 'bestAtBudget'])},
    {name: 'replay-curves.csv', mediaType: 'text/csv', text: csv(result.replay.curves, ['method', 'query', 'median', 'q25', 'q75'])},
    {name: 'replay-curves.svg', mediaType: 'image/svg+xml', text: optimizationCurveSvg(result)},
  );
  return files;
}

/** New observations create another dataset version; no original row or historical run is edited. */
export function prepareOptimizationFeedback(dataset, task, payload, previousDatasets = []) {
  verifyDataset(dataset);
  if (!task || task.status !== 'completed' || task.input?.kind !== 'optimization' || task.input?.parameters?.mode !== 'recommend' || task.input.datasetId !== dataset.id || task.input.datasetHash !== dataset.sha256 || task.result?.datasetId !== dataset.id || task.result?.datasetHash !== dataset.sha256) throw mcpError('Feedback must refer to a completed recommendation run for this exact dataset.', 409);
  if (payload?.confirmedConditions !== true) throw mcpError('Confirm that measured yields correspond to the recommended conditions and selected measurement method.');
  const measurements = payload.measurements;
  if (!Array.isArray(measurements) || !measurements.length || measurements.length > 8) throw mcpError('Provide 1–8 measured recommendations.');
  const group = optimizationCatalogue(dataset).groups.find(item => item.id === task.result.groupId);
  if (!group || group.sourceGroupHash !== task.result.sourceGroupHash) throw mcpError('The source condition cohort no longer matches the recommendation run.', 409);
  const requested = new Set(), experimentIds = new Set(dataset.data.map(row => row.experimentId));
  const allowedMethods = ['NMR', 'GC', 'HPLC', 'isolated', 'source-unspecified'];
  const records = measurements.map(measurement => {
    if (!measurement || Object.keys(measurement).some(key => !['candidateId', 'yieldPercent', 'experimentId', 'yieldMethod'].includes(key))) throw mcpError('Feedback only accepts a recommended candidate ID, measured yield, experiment ID and measurement method.');
    const recommendation = task.result.recommendations?.find(item => item.id === measurement.candidateId);
    if (!recommendation || requested.has(measurement.candidateId)) throw mcpError('Each measured candidate must be a distinct recommendation from this run.');
    requested.add(measurement.candidateId);
    if (typeof measurement.experimentId !== 'string' || !measurement.experimentId.trim() || measurement.experimentId.length > 200 || experimentIds.has(measurement.experimentId.trim())) throw mcpError('Each feedback experiment requires a new, distinct experiment ID.');
    experimentIds.add(measurement.experimentId.trim());
    if (typeof measurement.yieldPercent !== 'number' || !Number.isFinite(measurement.yieldPercent) || measurement.yieldPercent < 0 || measurement.yieldPercent > 100) throw mcpError('Measured yield must be a finite percentage from 0 to 100.');
    const yieldMethod = measurement.yieldMethod || group.yieldMethod;
    if (!allowedMethods.includes(yieldMethod)) throw mcpError('Select a recognized yield measurement method.');
    if (group.yieldMethod === 'source-unspecified' && !Object.hasOwn(measurement, 'yieldMethod')) throw mcpError('The source method is unspecified; explicitly select the measurement method for each new result.');
    if (yieldMethod !== group.yieldMethod) throw mcpError('New feedback must use the cohort measurement method. Import a separate dataset for a different measurement method.');
    return {candidateId: measurement.candidateId, experimentId: measurement.experimentId.trim(), yieldPercent: measurement.yieldPercent, yieldMethod, values: recommendation.values};
  }).sort((a, b) => natural(a.candidateId, b.candidateId));
  const submissionHash = digest({datasetId: dataset.id, datasetHash: dataset.sha256, taskId: task.id, records});
  const priorRows = new Map();
  const comparableFeedback = row => ({candidateId: row.optimizationCandidateId, experimentId: row.experimentId, yieldPercent: row.yieldPercent, yieldMethod: row.yieldMethod, values: Object.fromEntries(group.factors.map(({name}) => [name, row[name]]))});
  for (const previous of previousDatasets) {
    verifyDataset(previous);
    if (previous.provenance.sourceType !== 'optimization-feedback' || previous.provenance.parentDatasetId !== dataset.id || previous.provenance.parentDatasetHash !== dataset.sha256 || previous.provenance.recommendationTaskId !== task.id) throw mcpError('Previous feedback does not belong to this recommendation source.', 409);
    for (const row of previous.data.filter(item => item.optimizationTaskId === task.id)) {
      const candidateId = row.optimizationCandidateId, recommendation = task.result.recommendations?.find(item => item.id === candidateId);
      if (!recommendation || !validYield(row) || row.yieldMethod !== group.yieldMethod || digest(comparableFeedback(row).values) !== digest(recommendation.values)) throw mcpError('Previous feedback is inconsistent with the saved recommendation.', 409);
      const existing = priorRows.get(candidateId);
      if (existing && digest(comparableFeedback(existing)) !== digest(comparableFeedback(row))) throw mcpError('Conflicting earlier measurements exist for this candidate; review them before adding feedback.', 409);
      if (!existing) priorRows.set(candidateId, row);
    }
  }
  const previousExperimentIds = new Set([...priorRows.values()].map(row => row.experimentId));
  if (previousExperimentIds.size !== priorRows.size) throw mcpError('Earlier feedback reuses an experiment ID across candidates; resolve these records before adding feedback.', 409);
  const newRecords = records.filter(record => {
    const previous = priorRows.get(record.candidateId);
    if (previous) {
      if (digest(comparableFeedback(previous)) !== digest(record)) throw mcpError('This candidate already has a different confirmed measurement. Existing feedback cannot be overwritten.', 409);
      return false;
    }
    if (previousExperimentIds.has(record.experimentId)) throw mcpError('This experiment ID was already recorded for another candidate.', 409);
    return true;
  });
  const cumulativeRecords = [...priorRows.values()].map(comparableFeedback).concat(newRecords).sort((a, b) => natural(a.candidateId, b.candidateId));
  const feedbackHash = digest({datasetId: dataset.id, datasetHash: dataset.sha256, taskId: task.id, records: cumulativeRecords});
  const template = dataset.data.find(row => groupId(row) === group.id);
  const newRows = newRecords.map((record, index) => {
    const row = {schemaVersion: 'chemistry-final-v1', recordId: digest({feedbackHash, candidateId: record.candidateId}).slice(0, 24), identity: `optimization:${task.id}:${record.candidateId}`, experimentId: record.experimentId,
      family: template.family || '', reactionSystem: template.reactionSystem || '', substrateGroup: template.substrateGroup || '', plate: template.plate, section: template.section,
      sourceFile: `Optimization feedback ${task.id}`, sourceHash: feedbackHash, sourceSheet: 'Optimization feedback', sourceRow: priorRows.size + index + 1, headerRow: 0, yieldCell: `yieldPercent:${record.candidateId}`,
      yieldRaw: String(record.yieldPercent), yieldPercent: record.yieldPercent, yieldUnit: 'percent', yieldStatus: 'recorded', yieldMethod: record.yieldMethod,
      duplicateStatus: '', productRaw: '', productSmiles: '', productStatus: 'needs-confirmation', conditionCompleteness: 'partial',
      mappingNote: `User-confirmed measurement of recommendation ${record.candidateId} from ${task.id}; ${template.plate} identifies the parent condition cohort, not a newly documented physical plate.`,
      rawCells: JSON.stringify(record), rawFormulas: '{}', optimizationTaskId: task.id, optimizationCandidateId: record.candidateId, parentDatasetId: dataset.id};
    for (const name of conditionFields) row[name] = Object.hasOwn(record.values, name) ? record.values[name] : Object.hasOwn(group.fixedConditions, name) ? group.fixedConditions[name] : '';
    for (const i of [1, 2, 3]) { row[`substrate${i}Raw`] = template[`substrate${i}Raw`] || ''; row[`substrate${i}Smiles`] = template[`substrate${i}Smiles`] || ''; }
    return row;
  });
  const feedbackRows = [...priorRows.values(), ...newRows].sort((a, b) => natural(a.optimizationCandidateId, b.optimizationCandidateId));
  return {name: `${dataset.name} · feedback ${task.id}`, rows: [...dataset.data, ...feedbackRows], provenance: {...dataset.provenance, kind: 'experimental-results', schemaVersion: 'chemistry-final-v1', fileHash: feedbackHash, sourceType: 'optimization-feedback', parentDatasetId: dataset.id, parentDatasetHash: dataset.sha256, recommendationTaskId: task.id, feedbackHash, feedbackCount: feedbackRows.length, originalFileHash: dataset.provenance.originalFileHash || dataset.provenance.fileHash}, addedCount: newRows.length, submissionHash};
}
