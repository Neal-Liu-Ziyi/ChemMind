import {validateSchema, digest} from './validation.mjs';
import {csvCell} from './csv.mjs';

const text = {type: 'string', minLength: 1, maxLength: 2000};
const id = {type: 'string', minLength: 1, maxLength: 200};
const date = {type: 'string', minLength: 10, maxLength: 40};
const numeric = {type: ['number', 'null'], minimum: -1e8, maximum: 1e8};
const language = {type: 'string', enum: ['en', 'zh']};
const record = (properties, required) => ({type: 'object', properties, required, additionalProperties: true});
const records = item => ({type: 'array', maxItems: 10000, items: item});
const roles = ['reactant', 'product', 'reagent', 'catalyst', 'ligand', 'base', 'additive', 'solvent'];
const sourceSchema = {
  type: 'object', additionalProperties: false,
  required: ['reactions', 'evidence', 'components', 'reactionEncodings', 'componentEncodings'],
  properties: {
    reactions: {...records(record({id, sourceEvidenceId: id, availableToSystemAt: date, observedAt: date, revisionNumber: {type: 'integer', minimum: 1}, supersedesReactionId: {type: ['string', 'null'], maxLength: 200}, yieldPercent: {type: ['number', 'null'], minimum: 0, maximum: 100}, outcome: {type: 'string', enum: ['success', 'inconclusive', 'failure', 'unknown']}, temperatureC: numeric, durationHours: {type: ['number', 'null'], minimum: 0, maximum: 1e8}}, ['id', 'sourceEvidenceId', 'availableToSystemAt', 'revisionNumber'])), minItems: 1, maxItems: 2000},
    evidence: records(record({id, availableToSystemAt: date, evidenceBasis: {type: 'string', enum: ['observed', 'reported', 'inferred', 'unknown']}, sourceAvailable: {type: 'boolean'}, sourceFingerprint: text}, ['id', 'availableToSystemAt', 'evidenceBasis', 'sourceAvailable', 'sourceFingerprint'])),
    components: records(record({id, reactionId: id, role: {type: 'string', enum: roles}, position: {type: 'integer', minimum: 0}, smiles: {type: 'string', maxLength: 2000}, amountValue: numeric, equivalents: numeric}, ['id', 'reactionId', 'role', 'position'])),
    reactionEncodings: records(record({id, reactionId: id, createdAt: date, status: {type: 'string', enum: ['validated', 'invalid']}, canonicalReactionSmiles: {type: 'string', maxLength: 12000}, toolkit: text, toolkitVersion: text, encodingProfile: text}, ['id', 'reactionId', 'createdAt', 'status', 'canonicalReactionSmiles', 'toolkit', 'toolkitVersion', 'encodingProfile'])),
    componentEncodings: records(record({id, componentId: id, createdAt: date, status: {type: 'string', enum: ['validated', 'invalid']}, canonicalSmiles: {type: 'string', maxLength: 2000}, descriptors: {type: 'object', maxProperties: 100, additionalProperties: numeric}, morganFingerprint: {type: 'string', pattern: '^(?:[01]{2048})?$'}}, ['id', 'componentId', 'createdAt', 'status', 'canonicalSmiles', 'descriptors', 'morganFingerprint'])),
  },
};
const configurationSchema = {type: 'object', properties: {target: {type: 'string', enum: ['yield-percent', 'outcome']}, informationCutoff: date, testFraction: {type: 'number', minimum: 0.1, maximum: 0.5}, splitStrategy: {const: 'temporal-grouped'}}, required: ['target', 'informationCutoff', 'testFraction'], additionalProperties: false};
const snapshotSchema = {type: 'object', required: ['format', 'source', 'configuration', 'previewHash', 'contentHash', 'reviewConfirmed'], properties: {format: {const: 'chemmind-local-snapshot-v1'}, source: sourceSchema, configuration: configurationSchema, previewHash: {type: 'string', pattern: '^[a-f0-9]{64}$'}, contentHash: {type: 'string', pattern: '^[a-f0-9]{64}$'}, reviewConfirmed: {const: true}}, additionalProperties: false};
const schema = (properties, required) => ({type: 'object', properties: {...properties, language, includeArtifacts: {type: 'boolean'}}, required, additionalProperties: false});
export const modelingTools = [
  {name: 'modeling_preview', description: 'Build the platform temporal-grouped dataset preview from evidence, reaction and encoding records. Freeze requires reviewConfirmed and the reviewed expectedPreviewHash; it records a content hash, not server-enforced storage immutability.', inputSchema: schema({source: sourceSchema, configuration: configurationSchema, freeze: {type: 'boolean'}, reviewConfirmed: {type: 'boolean'}, expectedPreviewHash: {type: 'string', pattern: '^[a-f0-9]{64}$'}}, ['source', 'configuration'])},
  {name: 'modeling_check', description: 'Recompute and validate a reviewed local snapshot, then apply the platform baseline-model readiness checks.', inputSchema: schema({snapshot: snapshotSchema}, ['snapshot'])},
  {name: 'modeling_train', description: 'Fit the existing ridge or multinomial-logistic baseline on a reviewed, hash-verified snapshot; report frozen temporal holdout metrics, bootstrap intervals and simple comparators. Not Bayesian optimization or a calibrated reaction-success predictor.', inputSchema: schema({snapshot: snapshotSchema, configuration: {type: 'object', properties: {algorithm: {type: 'string', enum: ['ridge-regression', 'multinomial-logistic-regression']}, regularization: {type: 'number', minimum: 0.0001, maximum: 100}, randomSeed: {type: 'integer', minimum: 1, maximum: 2147483646}}, required: ['algorithm', 'regularization', 'randomSeed'], additionalProperties: false}}, ['snapshot', 'configuration'])},
];

function validateSource(source, configuration) {
  validateSchema(sourceSchema, source, 'en');
  validateSchema(configurationSchema, configuration, 'en');
  if (JSON.stringify(source).length > 8_000_000) throw new Error('Modeling source exceeds 8 MB.');
  const isDate = value => typeof value === 'string' && /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value));
  if (!isDate(configuration.informationCutoff) || Date.parse(configuration.informationCutoff) > Date.now() + 60000) throw new Error('informationCutoff must be a valid ISO instant and cannot be in the future.');
  for (const [kind, items] of Object.entries(source)) {
    if (new Set(items.map(item => item.id)).size !== items.length) throw new Error(`Duplicate IDs in ${kind}.`);
    for (const item of items) for (const field of ['availableToSystemAt', 'observedAt', 'createdAt']) {
      if (item[field] != null && !isDate(item[field])) throw new Error(`Invalid ISO instant in ${kind}.${field}.`);
    }
  }
  const reactionIds = new Set(source.reactions.map(item => item.id));
  const componentIds = new Set(source.components.map(item => item.id));
  if ([...source.components, ...source.reactionEncodings].some(item => !reactionIds.has(item.reactionId)) || source.componentEncodings.some(item => !componentIds.has(item.componentId))) throw new Error('Encoding/component references must resolve to supplied records.');
  for (const encoding of source.reactionEncodings.filter(item => item.status === 'validated')) {
    if (!encoding.canonicalReactionSmiles.includes('>')) throw new Error('A validated reaction encoding requires reaction SMILES.');
  }
  for (const encoding of source.componentEncodings.filter(item => item.status === 'validated')) {
    if (!encoding.canonicalSmiles || encoding.morganFingerprint.length !== 2048) throw new Error('A validated component encoding requires canonical SMILES and a 2048-bit Morgan fingerprint.');
  }
}

const contentHash = snapshot => digest({format: snapshot.format, source: snapshot.source, configuration: snapshot.configuration, previewHash: snapshot.previewHash, reviewConfirmed: snapshot.reviewConfirmed});
const jsonFile = (name, result) => ({name, mediaType: 'application/json', text: JSON.stringify(result, null, 2)});
const boundary = 'Uses the supplied local records. Source authenticity and continued availability outside this file are not independently verified. Hash verification detects edits; it is not server-enforced storage immutability.';
function localReadiness(readiness) {
  const checks = readiness.checks.map(check => check.code === 'IMMUTABLE_SNAPSHOT'
    ? {...check, label: 'Reviewed local snapshot', detail: 'Source/configuration hashes and the reviewed preview were recomputed. Local files are not write-protected.'}
    : check.code === 'CURRENT_SOURCE_EVIDENCE'
      ? {...check, label: 'Supplied source availability', detail: 'Included local evidence records indicate available observed/reported sources; external availability was not checked.'}
      : check);
  return {...readiness, checks, blockers: checks.filter(check => !check.passed)};
}
let modelingPromise;
async function modeling() {
  modelingPromise ??= import('../dist/modeling/index.mjs').catch(error => { modelingPromise = undefined; throw error; });
  return modelingPromise;
}

async function restoreSnapshot(snapshot, methods) {
  validateSchema(snapshotSchema, snapshot, 'en');
  validateSource(snapshot.source, snapshot.configuration);
  if (contentHash(snapshot) !== snapshot.contentHash) throw new Error('Snapshot content hash mismatch. Rebuild and review the preview.');
  const preview = methods.buildModelingDatasetPreview(snapshot.source, snapshot.configuration);
  if (preview.previewHash !== snapshot.previewHash) throw new Error('Snapshot preview changed. Rebuild and review the preview.');
  return {...preview, id: `LOCAL-${snapshot.contentHash}`, name: 'Reviewed local dataset snapshot', immutable: true, sourceValidation: {available: true}, rows: preview.rows.map((row, index) => ({...row, id: `ROW-${index + 1}`}))};
}

export async function callModeling(name, args) {
  const methods = await modeling();
  let result, files;
  if (name === 'modeling_preview') {
    validateSource(args.source, args.configuration);
    const preview = methods.buildModelingDatasetPreview(args.source, args.configuration);
    let snapshot = null;
    if (args.freeze) {
      if (args.reviewConfirmed !== true) throw new Error('Review the preview and explicitly set reviewConfirmed:true before freezing a local snapshot.');
      if (args.expectedPreviewHash !== preview.previewHash) throw new Error('expectedPreviewHash must match the preview that was reviewed; recheck the current preview before freezing.');
      snapshot = {format: 'chemmind-local-snapshot-v1', source: args.source, configuration: args.configuration, previewHash: preview.previewHash, reviewConfirmed: true};
      snapshot.contentHash = contentHash(snapshot);
    }
    result = {preview, snapshot, boundary};
    files = [jsonFile('modeling-preview.json', result), ...(snapshot ? [jsonFile('modeling-snapshot.json', snapshot)] : [])];
  } else {
    const snapshot = await restoreSnapshot(args.snapshot, methods);
    const readiness = localReadiness(methods.assessBaselineModelReadiness(snapshot));
    if (name === 'modeling_check') {
      result = {snapshotHash: args.snapshot.contentHash, readiness, boundary};
      files = [jsonFile('modeling-readiness.json', result)];
    } else if (name === 'modeling_train') {
      if (!readiness.ready) {
        const error = new Error('The reviewed local snapshot is not ready for baseline training. Inspect modeling_check for the blocking checks.');
        error.code = 'BASELINE_ML_NOT_READY';
        error.details = readiness;
        throw error;
      }
      result = {snapshotHash: args.snapshot.contentHash, ...methods.trainBaselineModel(snapshot, args.configuration), readiness, boundary};
      const columns = ['datasetRowId', 'sourceReactionId', 'partition', 'observed', 'predicted', 'residual'];
      const csv = [columns.join(','), ...result.predictions.map(row => columns.map(key => csvCell(row[key])).join(','))].join('\n');
      files = [jsonFile('modeling-result.json', result), jsonFile('model-artifact.json', result.artifact), {name: 'model-predictions.csv', mediaType: 'text/csv', text: '\ufeff' + csv}];
    } else throw new Error('Unknown modeling tool.');
  }
  return {result, files};
}
