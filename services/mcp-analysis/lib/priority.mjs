import {validateSchema, digest as priorityHash} from './validation.mjs';

let platformPromise;
async function platform() {
  platformPromise ??= import('../vendor/priority/recommendation-continuous.mjs').catch(error => {
    platformPromise = undefined;
    if (error.code === 'ERR_MODULE_NOT_FOUND') throw new Error('Priority bundle is missing. Run npm run build in services/mcp-analysis before using priority tools.');
    throw error;
  });
  return platformPromise;
}

const VERSION = 'standalone-priority-v1';
const text = {type: 'string', minLength: 1, maxLength: 1600};
const id = {type: 'string', minLength: 1, maxLength: 160};
const ids = {type: 'array', maxItems: 100, uniqueItems: true, items: id};
const strings = {type: 'array', maxItems: 12, items: text};
const language = {type: 'string', enum: ['en', 'zh']};
const object = (properties, required = []) => ({type: 'object', properties, required, additionalProperties: false});
const price = object({
  candidateId: id, unitPrice: {type: 'number', exclusiveMinimum: 0},
  currency: {type: 'string', pattern: '^[A-Z]{3}$'}, unit: {const: 'per-mmol'},
  contextKey: id, packageCategory: id, sourceIds: {...ids, minItems: 1},
  observedAt: text, provisional: {type: 'boolean'}, specification: text,
}, ['candidateId', 'unitPrice', 'currency', 'unit', 'contextKey', 'packageCategory', 'sourceIds']);
const source = object({
  id, kind: text, title: text, text: {type: 'string', maxLength: 12000}, quote: {type: 'string', maxLength: 4000},
  url: text, locator: text, fileHash: text, version: text, available: {type: 'boolean'},
}, ['id', 'kind']);
const criterion = object({key: id, score: {anyOf: [{type: 'number', minimum: 0, maximum: 25}, {type: 'null'}]}, reason: text, sourceIds: ids}, ['key', 'score']);
const dimension = object({
  key: {enum: ['evidence', 'feasibility', 'information', 'novelty', 'safety']},
  basis: {enum: ['direct', 'analogy', 'rule', 'unknown']}, reason: text, sourceIds: ids,
  assumptions: strings, missing: strings, criteria: {type: 'array', maxItems: 4, items: criterion},
}, ['key', 'basis', 'criteria']);
const candidate = object({
  id, name: text, canonicalSmiles: text, categoryId: id, categoryIds: ids,
  disposition: {enum: ['proposed', 'selected', 'included', 'caution', 'excluded']},
  verification: object({structure: {enum: ['validated', 'valid', 'invalid', 'unresolved', 'unknown']}}),
  exclusionReasons: strings,
  scoringTarget: object({status: {enum: ['resolved', 'unresolved']}, contextKey: id, reason: text,
    fixedReactants: {type: 'array', maxItems: 30, items: object({name: text, smiles: text}, ['name'])}}, ['status', 'contextKey']),
}, ['id', 'name', 'scoringTarget']);

export const priorityTools = [
  {name: 'priority_rubric', description: 'Return the exact current platform continuous research-priority rubric, six equal weights, and stable English or Chinese labels. Not a yield or success-probability model.',
    inputSchema: object({language, includeArtifacts: {type: 'boolean'}})},
  {name: 'priority_assess', description: 'Validate supplied criterion-level assessments and compute platform v5 priority scores, missing-contribution bounds and hard exclusions. Optional cost uses source-linked observed prices per mmol and a frozen comparable peer set.',
    inputSchema: object({candidate,
      assessment: object({dimensions: {type: 'array', maxItems: 5, items: dimension}, hardConflict: {type: 'boolean'}, conflictReason: {type: 'string', maxLength: 1600}, followupQueries: strings}, ['dimensions']),
      sources: {type: 'array', maxItems: 100, items: source},
      cost: object({observedPrice: price, frozenPeers: {type: 'array', maxItems: 100, items: price}, frozenAt: text}, ['observedPrice', 'frozenPeers']),
      language, includeArtifacts: {type: 'boolean'},
    }, ['candidate', 'assessment'])},
];

const englishLabels = {evidence: 'Evidence support', feasibility: 'Feasibility', information: 'Information value', novelty: 'Exploration value', safety: 'Safety controllability (preliminary)', cost: 'Cost efficiency'};
// Stable translations retain the source keys, numerical anchors and calculation.
const englishCriteria = {
  evidence: {
    reaction: ['Reaction precedent match', 'Applicable contrary evidence remains unresolved', 'Related reaction precedent exists, with mechanistic differences', 'Highly matched precedent; relevant differences have been checked'],
    substrate: ['Substrate applicability', 'Evidence indicates the substrate is unsuitable', 'Analogous substrates support the proposal; key substituent differences remain untested', 'Direct support exists for this substrate or a highly matched structure'],
    conditions: ['Condition relevance', 'Known conditions conflict with this scheme', 'Key conditions are similar but require adaptation', 'Key conditions and applicability boundaries match'],
    consistency: ['Evidence consistency', 'Strong contrary evidence remains unresolved', 'Supporting and contrary evidence have been identified', 'Independent evidence agrees and contrary evidence is reasonably addressed'],
  },
  feasibility: {
    site: ['Reaction site and mechanism', 'A clear conflict affects the target site or pathway', 'The pathway is plausible but key steps remain untested', 'Applicable evidence supports key steps and selectivity'],
    compatibility: ['Functional-group compatibility', 'An irreconcilable functional-group conflict exists', 'Major functional groups appear compatible; some compatibility remains untested', 'Evidence supports compatibility of major and minor functional groups'],
    competition: ['Competing pathways', 'Known competing reactions block the target', 'Major competing pathways and potential controls are identified', 'Applicable evidence supports competing-pathway controls'],
    execution: ['Practical execution', 'Necessary conditions cannot be met', 'A practicable direction exists; some resources need checking', 'Key reagents, equipment and conditions satisfy project constraints'],
  },
  information: {
    hypotheses: ['Hypothesis discrimination', 'Different outcomes distinguish no hypothesis', 'One explanation can be distinguished but confounding remains', 'Opposing outcomes are explicitly linked to the hypotheses they support'],
    gap: ['Critical knowledge gap', 'The experiment addresses no gap relevant to the current objective', 'It addresses a useful but noncritical question', 'It directly tests an unknown that determines research progress'],
    interpretability: ['Result interpretability', 'The result cannot be attributed', 'Detection and controls are plausible but ambiguity remains', 'Explicit observations and controls distinguish the main explanations'],
    decision: ['Decision impact', 'The result changes no subsequent decision', 'The result influences a local condition choice', 'How different results change the next route is explicit'],
  },
  novelty: {
    class: ['Category coverage', 'Repeats an already covered category', 'Extends a related subclass', 'Fills an uncovered category relevant to the objective'],
    electronic: ['Electronic-property coverage', 'Repeats already tested electronic properties', 'Introduces a meaningful electronic difference', 'Tests an uncovered critical electronic boundary'],
    steric: ['Steric coverage', 'Repeats the current steric conditions', 'Introduces a meaningful steric change', 'Tests an uncovered critical steric boundary'],
    boundary: ['Mechanistic and structural boundaries', 'Irrelevant to the objective or entirely repetitive', 'Extends one relevant structural boundary', 'Tests a new relevant pathway or critical applicability boundary'],
  },
  safety: {
    hazard: ['Intrinsic hazard control', 'Applicable evidence indicates hazards cannot be controlled', 'Hazard information and a feasible control direction exist', 'Hazard information adequately matches available controls'],
    scale: ['Scale and operating conditions', 'Scale or conditions create an uncontrollable risk', 'Scale-related risks are known; some controls need checking', 'Applicable evidence supports the scale, conditions and control capability'],
    incompatibility: ['Incompatibilities and by-products', 'An uncontrollable incompatibility exists', 'Major incompatibilities and handling directions are identified', 'Adequate evidence supports by-product and compatibility controls'],
    protection: ['Protection and disposal', 'Necessary protection cannot be implemented', 'Protection and disposal directions are plausible; facilities need checking', 'Required protection and disposal match the actual facilities'],
  },
};

const fallbackEnglish = {
  '需要可核对的逐底物评价。': 'A verifiable substrate-specific assessment is needed.',
  '评分对象待明确': 'The assessment target is unresolved.',
  '可变底物身份待明确': 'The variable-substrate identity is unresolved.',
  '评分对象': 'Assessment target',
  '等待底物的可核对摩尔单价及同背景比较基准；不需要实验用量。': 'Verifiable substrate price per mmol and a comparable fixed-background benchmark are needed; reaction amounts are not required.',
  '摩尔单价／比较基准': 'Price per mmol / comparison benchmark',
  '缺少该子项的可核对依据。': 'Verifiable evidence for this criterion is missing.',
  '按逐项依据计算，缺项保留区间。': 'Calculated from criterion-level assessments; missing contributions remain bounded.',
  '有明确的安全控制冲突': 'An explicit safety-control conflict exists.',
  '存在硬性约束冲突': 'A hard-constraint conflict exists.',
};

function rubric(lang, dimensions) {
  return dimensions.map(d => {
    const result = structuredClone(d);
    if (lang === 'en') {
      result.label = englishLabels[d.key];
      result.criteria = d.criteria.map(c => {
        const [label, ...anchors] = englishCriteria[d.key][c.key];
        return {...c, label, anchors: c.anchors.map((a, i) => ({...a, description: anchors[i]}))};
      });
    }
    return result;
  });
}

function localizeAssessment(result, lang, dimensions) {
  if (lang !== 'en') return result;
  const labels = new Map(dimensions.flatMap(d => d.criteria.map(c => [c.label, englishCriteria[d.key][c.key][0]])));
  const translate = value => fallbackEnglish[value] || labels.get(value) || value;
  return {...result, conflictReason: translate(result.conflictReason), dimensions: result.dimensions.map(d => ({...d,
    reason: translate(d.reason), missing: d.missing.map(translate),
    criteria: d.criteria.map(c => ({...c, label: englishCriteria[d.key][c.key][0], reason: translate(c.reason)})),
  }))};
}

function costAssessment(input, target, sources, lang) {
  const t = (en, zh) => lang === 'en' ? en : zh;
  const unknown = (reason, diagnostics = []) => ({key: 'cost', score: null, range: [0, 100], basis: 'unknown', reason,
    sources: [], assumptions: [], missing: diagnostics.length ? diagnostics : [reason], criteria: [], scale: 100,
    input: input || null, method: '100 / (1 + molarUnitPrice / frozenPeerMedian)', scope: 'variable-substrate nominal price per mmol; not experiment cost'});
  if (!input) return unknown(t('Observed substrate price per mmol and a frozen comparable peer set are required.', '需要底物实际摩尔单价及冻结的可比候选集合。'));
  const observed = input.observedPrice, peers = input.frozenPeers;
  const available = new Map(sources.filter(s => s.available !== false).map(s => [s.id, s]));
  const issues = [];
  if (observed.candidateId !== target.id || observed.contextKey !== target.scoringTarget.contextKey) issues.push(t('Observed price does not match the candidate and fixed background.', '报价与候选或固定背景不一致。'));
  if (peers.length < 2 || new Set(peers.map(p => p.candidateId)).size !== peers.length) issues.push(t('At least two distinct candidate prices, with no duplicate candidates, are required.', '至少需要两个不同候选的价格，且候选不得重复。'));
  const matching = peers.find(p => p.candidateId === target.id);
  if (!matching || matching.unitPrice !== observed.unitPrice || priorityHash(matching) !== priorityHash(observed)) issues.push(t('The frozen peers must include the exact observed price record for this candidate.', '冻结比较集合必须包含当前候选的同一条实际报价记录。'));
  if (peers.some(p => ['contextKey', 'currency', 'packageCategory', 'unit'].some(k => p[k] !== observed[k]))) issues.push(t('All frozen peers must share fixed background, currency, package category and unit.', '冻结候选必须使用相同固定背景、币种、包装类别及单位。'));
  if ([observed, ...peers].some(p => p.sourceIds.some(s => !available.has(s)))) issues.push(t('Every price needs available source identifiers; a missing or stale source keeps cost unknown.', '每条报价均需有效来源；缺失或失效来源使成本保持未知。'));
  if (issues.length) return unknown(t('The cost inputs are not a verified comparable price set.', '成本输入尚不构成有效的可比价格集合。'), issues);
  const sorted = peers.map(p => p.unitPrice).sort((a, b) => a - b), middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[middle] : sorted[middle - 1] / 2 + sorted[middle] / 2;
  const score = 100 / (1 + observed.unitPrice / median);
  return {key: 'cost', score, range: [score, score], basis: 'rule',
    reason: t('Calculated from source-linked observed nominal prices per mmol within the frozen comparison group.', '按冻结比较组中带来源的实际名义摩尔单价计算。'),
    sources: [...new Set([observed, ...peers].flatMap(p => p.sourceIds))].map(k => available.get(k)),
    assumptions: [t('Supplied prices are already standardized and identity/specification matched; the tool does not verify vendor pages or perform unit conversion.', '输入价格已标准化且身份与规格匹配；此工具不核实供应商网页或执行单位换算。')],
    missing: [], criteria: [], scale: 100, provisional: [observed, ...peers].some(p => p.provisional === true),
    method: '100 / (1 + molarUnitPrice / frozenPeerMedian)', scope: 'variable-substrate nominal price per mmol; not experiment cost',
    unitPrice: observed.unitPrice, currency: observed.currency, unit: observed.unit, frozenPeerMedian: median,
    comparisonHash: priorityHash(peers), input,
  };
}

function validateAssessmentInput(args, rules) {
  const sources = args.sources || [];
  if (new Set(sources.map(s => s.id)).size !== sources.length) throw new Error('Source identifiers must be unique.');
  const dimensions = args.assessment.dimensions;
  if (new Set(dimensions.map(d => d.key)).size !== dimensions.length) throw new Error('Dimension keys must be unique.');
  for (const d of dimensions) {
    const allowed = new Set(rules.find(v => v.key === d.key).criteria.map(c => c.key));
    if (new Set(d.criteria.map(c => c.key)).size !== d.criteria.length || d.criteria.some(c => !allowed.has(c.key))) throw new Error(`Invalid or duplicate criterion key in ${d.key}.`);
  }
  if (args.assessment.hardConflict && !args.assessment.conflictReason?.trim()) throw new Error('A hard conflict requires its reason.');
}

export async function callPriority(name, args = {}) {
  const tool = priorityTools.find(t => t.name === name);
  if (!tool) throw new Error(`Unknown priority tool: ${name}`);
  const lang = args.language || 'zh';
  validateSchema(tool.inputSchema, args, lang);
  const {CONTINUOUS_DIMENSIONS, CONTINUOUS_VERSION, normalizeContinuousAssessment} = await platform();
  const metadata = {version: CONTINUOUS_VERSION, helperVersion: VERSION, language: lang, inputHash: priorityHash(args)};
  let result;
  if (name === 'priority_rubric') {
    result = {...metadata, dimensions: rubric(lang, CONTINUOUS_DIMENSIONS), aggregation: 'arithmetic-mean-of-six; missing-criteria-bounds',
      boundary: lang === 'en' ? 'Criterion anchors are reference points, not bins. Missing is not zero. Bounds describe missing contributions, not confidence intervals. Priority is not yield or success probability.' : '子项锚点不是取值分箱；缺项不计零。区间表示缺失贡献而非置信区间；优先级不是产率或成功概率。'};
  } else {
    validateAssessmentInput(args, CONTINUOUS_DIMENSIONS);
    const sources = args.sources || [], cost = costAssessment(args.cost, args.candidate, sources, lang);
    const normalized = normalizeContinuousAssessment(args.candidate, args.assessment, sources, {cost});
    result = {...localizeAssessment(normalized, lang, CONTINUOUS_DIMENSIONS), ...metadata,
      inputSnapshot: {candidate: args.candidate, assessment: args.assessment, sources, cost: args.cost || null},
      hasNonCostBasis: normalized.dimensions.some(d => d.key !== 'cost' && (d.score !== null || d.criteria.some(c => c.score !== null))),
      authority: lang === 'en' ? 'Validated input structure and reproduced platform scoring calculations. Scientific assessments and price observations are supplied inputs; source semantics and experimental validity are not verified.' : '已检查输入结构并复用平台评分计算；科学判断与报价由输入提供，未核实来源语义或实验有效性。',
    };
  }
  return {result, files: [{name: name === 'priority_rubric' ? 'priority-rubric.json' : 'priority-assessment.json', mediaType: 'application/json', text: JSON.stringify(result, null, 2)}]};
}
