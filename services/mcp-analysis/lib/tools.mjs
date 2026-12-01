import {analyzeRows, analysisFiles, checkData} from './analysis.mjs';
import {validateSchema, digest} from './validation.mjs';
import {chemistryTools, callChemistry} from './chemistry.mjs';
import {modelingTools, callModeling} from './modeling.mjs';
import {priorityTools, callPriority} from './priority.mjs';
import {optimizationTools, callOptimization} from './optimization.mjs';

const rows = {type: 'array', minItems: 1, maxItems: 20000, items: {type: 'object'}};
const language = {type: 'string', enum: ['en', 'zh']};
export const analysisTools = [
  {name: 'analyze_yields', description: 'Describe experimental values grouped by a selected column. Duplicate rows are retained and flagged. No causal claims or significance testing.', inputSchema: {type: 'object', properties: {rows, groupColumn: {type: 'string'}, valueColumn: {type: 'string'}, unit: {type: 'string', enum: ['percent', 'fraction', 'numeric']}, language, includeArtifacts: {type: 'boolean'}}, required: ['rows', 'groupColumn', 'valueColumn', 'unit'], additionalProperties: false}},
  {name: 'check_data', description: 'Count data rows, missing cells and duplicate rows without dropping data.', inputSchema: {type: 'object', properties: {rows, language}, required: ['rows'], additionalProperties: false}},
];

export function listTools({chemistry = false, modeling = false, priority = false, optimization = false} = {}) {
  return [...analysisTools, ...(chemistry ? chemistryTools : []), ...(modeling ? modelingTools : []), ...(priority ? priorityTools : []), ...(optimization ? optimizationTools : [])];
}

export async function executeTool(name, args, options = {}) {
  const tool = listTools(options).find(item => item.name === name);
  if (!tool) throw new Error(`Unknown or disabled tool: ${name}`);
  const language = args?.language ?? 'zh';
  validateSchema(tool.inputSchema, args, language);
  if (name.startsWith('chemistry_')) return callChemistry(name, args);
  if (name.startsWith('modeling_')) return callModeling(name, args);
  if (name.startsWith('priority_')) return callPriority(name, args);
  if (name.startsWith('optimization_')) return callOptimization(name, args);
  if (name === 'analyze_yields') {
    const result = analyzeRows(args.rows, args);
    return {result, files: analysisFiles(result, {language})};
  }
  const result = checkData(args.rows, args);
  return {result, files: [{name: 'data-check.json', mediaType: 'application/json', text: JSON.stringify(result, null, 2)}]};
}

export function toolResponse({result, files}, includeArtifacts) {
  return {
    content: [
      {type: 'text', text: JSON.stringify(result)},
      ...(includeArtifacts ? files.map(file => ({type: 'resource', resource: {uri: `memory://chemmind/${digest(result)}/${file.name}`, mimeType: file.mediaType, text: file.text}})) : []),
    ],
    structuredContent: result,
  };
}
