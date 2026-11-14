import * as repo from '../repositories/mcp-repository.mjs';
import {withTransaction} from '../repositories/database.mjs';
import {testConnection} from './mcp-service.mjs';
import {mcpError} from './mcp-policy.mjs';

// Explicit project setup, not an authorization side effect of a GET or model call.
// The reserved local-analysis preset always runs the bundled trusted process.
export async function enableLocalAnalysis(principal,projectId){
 if(!principal.admin)throw mcpError('仅管理员可启用本地分析服务。',403);
 await repo.projectAccess(principal,projectId,true);
 return withTransaction(async lock=>{
  await lock.query("SELECT pg_advisory_xact_lock(hashtext('autoresearch-local-mcp-setup'))");
  let c=(await repo.connections()).find(c=>c.transport==='stdio'&&c.endpoint==='local-analysis'&&c.project_ids.length===1&&c.project_ids[0]===projectId);
  if(c?.enabled&&c.status==='ready'&&['analyze_yields','check_data'].every(name=>c.approvals[name]?.automatic&&c.approvals[name]?.fingerprint===c.tools.find(t=>t.name===name)?.fingerprint))return c;
  c=await repo.saveConnection(principal,{...(c?{id:c.id,revision:c.revision}:{}),name:'本地实验数据分析',transport:'stdio',endpoint:'local-analysis',projectIds:[projectId],enabled:true});
  c=await testConnection(principal,c.id);
  if(c.tools.length!==2||!['analyze_yields','check_data'].every(name=>c.tools.some(t=>t.name===name)))throw mcpError('本地分析工具定义与预期不一致，尚未授权。',409);
  return repo.approveTools(principal,c.id,{revision:c.revision,tools:[{name:'analyze_yields',effect:'compute',rowParameter:'rows',automatic:true},{name:'check_data',effect:'read',rowParameter:'rows',automatic:true}]});
 });
}
