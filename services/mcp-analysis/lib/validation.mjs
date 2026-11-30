import crypto from 'node:crypto';
import Ajv from 'ajv';
import Ajv2020 from 'ajv/dist/2020.js';

export const mcpError = (message, status = 400) => Object.assign(new Error(message), {status});
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().filter(key => value[key] !== undefined).map(key => [key, canonical(value[key])]));
  return value;
}
export const digest = value => crypto.createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(canonical(value))).digest('hex');
export function validateLanguage(language = 'zh') {
  if (!['en', 'zh'].includes(language)) throw mcpError('language must be en or zh.');
  return language;
}
export function validateSchema(schema, value, language = 'zh') {
  validateLanguage(language);
  if (JSON.stringify(schema).length > 60000) throw mcpError(language === 'en' ? 'Tool input schema is too large.' : '工具输入定义过大。');
  const Validator = schema.$schema?.includes('2020-12') ? Ajv2020 : Ajv;
  const validate = new Validator({strict: false, allErrors: false, validateFormats: false}).compile(schema);
  if (!validate(value)) throw mcpError(`${language === 'en' ? 'Invalid tool arguments: ' : '工具参数无效：'}${validate.errors?.[0]?.instancePath || '/'} ${validate.errors?.[0]?.message || ''}`);
}
export function validateRows(rows, language = 'zh') {
  validateLanguage(language);
  if (!Array.isArray(rows) || !rows.length || rows.length > 20000) throw mcpError(language === 'en' ? 'Data must contain 1-20000 rows.' : '数据需要包含 1–20000 行。');
  if (JSON.stringify(rows).length > 8_000_000) throw mcpError(language === 'en' ? 'Parsed data exceeds 8 MB; split the dataset.' : '解析后的数据超过 8 MB，请拆分数据。');
  if (rows.some(row => !row || Array.isArray(row) || typeof row !== 'object' || Object.keys(row).length > 100 || Object.entries(row).some(([key, value]) => !key || key.length > 160 || !['string', 'number', 'boolean'].includes(typeof value) && value !== null || typeof value === 'number' && !Number.isFinite(value)))) throw mcpError(language === 'en' ? 'Data must be a table with valid column names and finite numeric, text, boolean or null cells.' : '数据必须是具有有效列名、有限数值或文本单元格的表格。');
  return rows;
}
