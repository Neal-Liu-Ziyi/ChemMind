import crypto from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import Ajv from 'ajv';
import Ajv2020 from 'ajv/dist/2020.js';

export const mcpError=(message,status=400)=>Object.assign(new Error(message),{status});
function canonical(value){if(Array.isArray(value))return value.map(canonical);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().filter(k=>value[k]!==undefined).map(k=>[k,canonical(value[k])]));return value;}
export const digest=value=>crypto.createHash('sha256').update(typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(canonical(value))).digest('hex');
export const uid=prefix=>`${prefix}-${crypto.randomUUID()}`;
export const adminPrincipal=username=>({id:`admin:${username}`,admin:true});
export function authorize(principal,projectId,write=false){
 if(!principal)throw mcpError('需要 MCP 身份认证。',401);
 if(principal.admin)return;
 if(!principal.project_ids?.includes(projectId)||!principal.scopes?.includes(write?'write':'read'))throw mcpError('无权访问此项目或执行此操作。',403);
}
export function validateSchema(schema,value){
 if(JSON.stringify(schema).length>60000)throw mcpError('工具输入定义过大。');
 const Validator=schema.$schema?.includes('2020-12')?Ajv2020:Ajv;
 const validate=new Validator({strict:false,allErrors:false,validateFormats:false}).compile(schema);
 if(!validate(value))throw mcpError(`工具参数无效：${validate.errors?.[0]?.instancePath||'/'} ${validate.errors?.[0]?.message||''}`);
}
export function validateRows(rows){
 if(!Array.isArray(rows)||!rows.length||rows.length>20000)throw mcpError('数据需要包含 1–20000 行。');
 if(JSON.stringify(rows).length>8_000_000)throw mcpError('解析后的数据超过 8 MB，请拆分数据。');
 if(rows.some(r=>!r||Array.isArray(r)||typeof r!=='object'||Object.keys(r).length>100||Object.entries(r).some(([k,v])=>!k||k.length>160||!['string','number','boolean'].includes(typeof v)&&v!==null||typeof v==='number'&&!Number.isFinite(v))))throw mcpError('数据必须是具有有效列名、有限数值或文本单元格的表格。');
 return rows;
}
export function connectionConfig(input){
 const name=String(input.name||'').trim(),endpoint=String(input.endpoint||'').trim();
 if(!name||name.length>100||!['http','stdio'].includes(input.transport))throw mcpError('请填写服务名及传输方式。');
 if(!Array.isArray(input.projectIds)||!input.projectIds.length||input.projectIds.length>100||input.projectIds.some(p=>typeof p!=='string'||p.length>100))throw mcpError('请选择服务可访问的项目。');
 if(input.transport==='http'){
  const u=new URL(endpoint);
  if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.hash||u.search)throw mcpError('服务地址必须是不含凭证、查询参数的 HTTP(S) 地址。');
 }else if(!/^[a-zA-Z0-9_-]{1,80}$/.test(endpoint))throw mcpError('stdio 需要服务器上已注册的启动配置名。');
 return {name,endpoint,transport:input.transport,projectIds:[...new Set(input.projectIds)],enabled:input.enabled!==false};
}
// An administrator configures exact origins; no unrestricted URL fetching or redirects.
export function allowedUrl(value,env=process.env){
 const u=new URL(value),allowed=(env.AUTO_R_MCP_ALLOWED_ORIGINS||'').split(',').map(s=>s.trim()).filter(Boolean);
 if(!allowed.includes(u.origin)||u.username||u.password||u.hash||!['https:','http:'].includes(u.protocol))throw mcpError('该服务来源尚未在 AUTO_R_MCP_ALLOWED_ORIGINS 中授权。',403);
 return u;
}
let keyPromise;
async function secretKey(){
 if(process.env.AUTO_R_MCP_SECRET_KEY){const key=Buffer.from(process.env.AUTO_R_MCP_SECRET_KEY,'hex');if(key.length!==32)throw mcpError('MCP 密钥配置无效。',503);return key;}
 if(!keyPromise)keyPromise=(async()=>{const file=path.resolve(process.env.AUTO_R_RUNTIME_ROOT||'runtime','state/mcp-secret.key');await mkdir(path.dirname(file),{recursive:true,mode:0o700});try{await writeFile(file,crypto.randomBytes(32),{flag:'wx',mode:0o600});}catch(e){if(e.code!=='EEXIST')throw e;}const key=await readFile(file);if(key.length!==32)throw mcpError('MCP 本地密钥无效。',503);return key;})().catch(e=>{keyPromise=null;throw e;});
 return keyPromise;
}
export async function seal(value){if(!value)return null;const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',await secretKey(),iv),bytes=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);return [iv,cipher.getAuthTag(),bytes].map(b=>b.toString('base64')).join('.');}
export async function unseal(value){if(!value)return '';const [iv,tag,bytes]=value.split('.').map(s=>Buffer.from(s,'base64')),cipher=crypto.createDecipheriv('aes-256-gcm',await secretKey(),iv);cipher.setAuthTag(tag);return Buffer.concat([cipher.update(bytes),cipher.final()]).toString('utf8');}
export const publicConnection=({secret,oauth_state,...c})=>({...c,hasCredential:!!secret,authorizationUrl:oauth_state?.expires>Date.now()?oauth_state.url:null});
export const safeError=error=>error?.status?String(error.message).slice(0,400):'外部服务或任务执行失败，请检查连接与服务日志；未自动重复提交。';
