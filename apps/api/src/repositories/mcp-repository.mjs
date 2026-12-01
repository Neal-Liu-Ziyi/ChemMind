import crypto from 'node:crypto';
import {query,withTransaction} from './database.mjs';
import {authorize,mcpError,digest,uid,connectionConfig,seal,publicConnection,validateRows} from '../services/mcp-policy.mjs';

export const audit=(principal,projectId,action,detail={})=>query('INSERT INTO mcp_audit(principal,project_id,action,detail) VALUES($1,$2,$3,$4)',[principal.id,projectId,action,detail]);
export async function projectAccess(principal,id,write=false){authorize(principal,id,write);const p=(await query("SELECT p.id,p.name,p.objective,p.constraints,p.status FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox'",[id])).rows[0];if(!p)throw mcpError('项目不可用。',404);return p;}
export async function projects(principal){return (await query("SELECT p.id,p.name,p.objective FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.status='active' AND g.status='active' AND p.mode<>'public-sandbox' AND ($1::boolean OR p.id=ANY($2::text[])) ORDER BY p.name",[!!principal.admin,principal.project_ids||[]])).rows;}
export async function connection(id){const c=(await query('SELECT * FROM mcp_connections WHERE id=$1',[id])).rows[0];if(!c)throw mcpError('MCP 服务不存在。',404);return c;}
export async function connections(){return (await query('SELECT * FROM mcp_connections ORDER BY created_at DESC')).rows.map(publicConnection);}
export async function saveConnection(principal,input){
 if(!principal.admin)throw mcpError('仅管理员可配置连接。',403);
 const c=connectionConfig(input);for(const id of c.projectIds)await projectAccess(principal,id);
 const old=input.id?await connection(input.id):null;
 const authMode=input.authMode||old?.auth_mode||'bearer';if(!['bearer','oauth'].includes(authMode)||c.transport==='stdio'&&authMode==='oauth')throw mcpError('认证方式无效。');
 const changed=old&&(old.endpoint!==c.endpoint||old.transport!==c.transport||old.auth_mode!==authMode),secret=authMode==='oauth'?(changed?null:old?.secret):Object.hasOwn(input,'credential')?await seal(String(input.credential).slice(0,8000)):changed?null:old?.secret;
 if(old){if(Number(input.revision)!==old.revision)throw mcpError('连接已被修改，请刷新。',409);const updated=await query('UPDATE mcp_connections SET name=$2,transport=$3,endpoint=$4,project_ids=$5,enabled=$6,secret=$7,tools=$8,approvals=$9,auth_mode=$10,oauth_state=CASE WHEN $11 THEN NULL ELSE oauth_state END,revision=revision+1,updated_at=NOW() WHERE id=$1 AND revision=$12',[old.id,c.name,c.transport,c.endpoint,c.projectIds,c.enabled,secret,JSON.stringify(changed?[]:old.tools),changed?{}:old.approvals,authMode,!!changed,input.revision]);if(!updated.rowCount)throw mcpError('连接已被修改，请刷新。',409);}
 else await query('INSERT INTO mcp_connections(id,name,transport,endpoint,project_ids,enabled,secret,auth_mode) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[input.id=uid('MCP'),c.name,c.transport,c.endpoint,c.projectIds,c.enabled,secret,authMode]);
 await audit(principal,null,'connection.saved',{id:input.id});return publicConnection(await connection(input.id));
}
export async function discovered(id,tools,status='ready',error=null,revision){const r=await query('UPDATE mcp_connections SET tools=$2,status=$3,error=$4,revision=revision+1,updated_at=NOW() WHERE id=$1 AND revision=$5',[id,JSON.stringify(tools),status,error,revision]);if(!r.rowCount)throw mcpError('发现工具期间连接已变化，请重新检查。',409);return publicConnection(await connection(id));}
export async function approveTools(principal,id,{revision,tools}){
 if(!principal.admin)throw mcpError('仅管理员可授权工具。',403);const c=await connection(id);
 if(revision!==c.revision)throw mcpError('工具列表已变化，请刷新后授权。',409);
 if(!Array.isArray(tools)||tools.length>100)throw mcpError('工具授权格式无效。');
 const approvals={};for(const input of tools){const t=c.tools.find(t=>t.name===input.name);if(!t||!['read','compute','write'].includes(input.effect))throw mcpError('工具或操作类型无效。');
 const rowParameter=String(input.rowParameter||'');if(rowParameter&&!Object.hasOwn(t.inputSchema?.properties||{},rowParameter))throw mcpError('数据行参数不在工具输入定义中。');
 approvals[t.name]={fingerprint:t.fingerprint,effect:input.effect,rowParameter,automatic:input.effect!=='write'&&input.automatic===true};}
 const result=await query('UPDATE mcp_connections SET approvals=$2,revision=revision+1 WHERE id=$1 AND revision=$3',[id,approvals,revision]);if(!result.rowCount)throw mcpError('配置已变化。',409);
 await audit(principal,null,'tools.approved',{id,tools:Object.keys(approvals)});return publicConnection(await connection(id));
}
export async function createToken(principal,{name,projectIds,write=false,days=30}){
 if(!principal.admin)throw mcpError('仅管理员可创建访问令牌。',403);
 if(!String(name||'').trim()||!Array.isArray(projectIds)||!projectIds.length||projectIds.length>100||!Number.isInteger(days)||days<1||days>365)throw mcpError('请填写令牌名、项目及 1–365 天有效期。');
 for(const id of projectIds)await projectAccess(principal,id);
 const token=`armcp_${crypto.randomBytes(32).toString('base64url')}`,id=uid('MCPT');
 await query("INSERT INTO mcp_tokens(id,name,token_hash,project_ids,scopes,expires_at) VALUES($1,$2,$3,$4,$5,NOW()+$6*INTERVAL '1 day')",[id,String(name).slice(0,100),digest(token),projectIds,write?['read','write']:['read'],days]);
 await audit(principal,null,'token.created',{id,projectIds,write});return {id,token};
}
export async function authenticateToken(value){if(!/^armcp_[\w-]{43}$/.test(value||''))return null;return (await query('SELECT id,name,project_ids,scopes FROM mcp_tokens WHERE token_hash=$1 AND NOT revoked AND expires_at>NOW()',[digest(value)])).rows[0]||null;}
export async function tokens(){return (await query('SELECT id,name,project_ids,scopes,expires_at,revoked,created_at FROM mcp_tokens ORDER BY created_at DESC')).rows;}
export async function revokeToken(principal,id){if(!principal.admin)throw mcpError('无权撤销。',403);await query('UPDATE mcp_tokens SET revoked=TRUE WHERE id=$1',[id]);await query("UPDATE mcp_tasks SET cancel_requested=TRUE WHERE principal=$1 AND status IN ('queued','running','waiting')",[id]);await audit(principal,null,'token.revoked',{id});}
export async function addDataset(principal,projectId,{name,rows,provenance={}}){await projectAccess(principal,projectId,true);validateRows(rows);if(!String(name||'').trim())throw mcpError('请输入数据名称。');const id=uid('DATA'),hash=digest(rows);await query('INSERT INTO mcp_datasets(id,project_id,name,data,sha256,provenance) VALUES($1,$2,$3,$4,$5,$6)',[id,projectId,String(name).slice(0,200),JSON.stringify(rows),hash,provenance]);await audit(principal,projectId,'dataset.created',{id,rows:rows.length,sha256:hash});return {id,name,sha256:hash,rows:rows.length};}
export async function datasets(principal,projectId){await projectAccess(principal,projectId);return (await query('SELECT id,name,sha256,provenance,created_at,jsonb_array_length(data) AS rows,data->0 AS sample FROM mcp_datasets WHERE project_id=$1 ORDER BY created_at DESC LIMIT 200',[projectId])).rows;}
export async function addExperimentalDataset(principal,projectId,input){
 await projectAccess(principal,projectId,true);validateRows(input.rows);
 return withTransaction(client=>addExperimentalDatasetInTransaction(client,principal,projectId,input));
}
export async function addExperimentalDatasetInTransaction(client,principal,projectId,input){
  authorize(principal,projectId,true);validateRows(input.rows);
  const active=await client.query("SELECT p.id FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox'",[projectId]);
  if(!active.rowCount)throw mcpError('项目不可用。',404);
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',[`experimental:${projectId}:${input.provenance.fileHash}`]);
  const existing=(await client.query("SELECT id,name,sha256,jsonb_array_length(data) AS rows FROM mcp_datasets WHERE project_id=$1 AND provenance->>'kind'='experimental-results' AND provenance->>'fileHash'=$2 AND provenance->>'schemaVersion'=$3 LIMIT 1",[projectId,input.provenance.fileHash,input.provenance.schemaVersion])).rows[0];
  if(existing)return existing;
  const id=uid('DATA'),hash=digest(input.rows);
  await client.query('INSERT INTO mcp_datasets(id,project_id,name,data,sha256,provenance) VALUES($1,$2,$3,$4,$5,$6)',[id,projectId,String(input.name).slice(0,200),JSON.stringify(input.rows),hash,input.provenance]);
  await client.query('INSERT INTO mcp_audit(principal,project_id,action,detail) VALUES($1,$2,$3,$4)',[principal.id,projectId,'experimental.imported',{id,rows:input.rows.length,sha256:hash}]);
  return {id,name:input.name,sha256:hash,rows:input.rows.length};
}
export async function dataset(principal,projectId,id){await projectAccess(principal,projectId);const d=(await query('SELECT * FROM mcp_datasets WHERE id=$1 AND project_id=$2',[id,projectId])).rows[0];if(!d)throw mcpError('数据不属于此项目。',404);return d;}
export async function enqueue(principal,projectId,input,requestKey){
 await projectAccess(principal,projectId,true);
 if(typeof requestKey!=='string'||!requestKey||requestKey.length>150)throw mcpError('需要唯一请求编号。');
 const hash=digest(input),id=uid('MTASK');
 const r=await query('INSERT INTO mcp_tasks(id,project_id,principal,request_key,input_hash,input) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(principal,project_id,request_key) DO NOTHING RETURNING *',[id,projectId,principal.id,requestKey,hash,input]);
 const task=r.rows[0]||(await query('SELECT * FROM mcp_tasks WHERE principal=$1 AND project_id=$2 AND request_key=$3',[principal.id,projectId,requestKey])).rows[0];
 if(task.input_hash!==hash)throw mcpError('相同请求编号不能提交不同参数。',409);if(r.rowCount)await audit(principal,projectId,'task.submitted',{id,kind:input.kind});return publicTask(task);
}
function resultSummary(result){
 if(!result)return result;
 const r={...result};
 if(r.output){const structured=r.output.structuredContent;r.output={isError:r.output.isError,structuredContent:structured&&JSON.stringify(structured).length<=16000?structured:undefined,fullOutputArtifact:'external-result.json'};}
 if(r.analysis)r.analysis=resultSummary(r.analysis);
 if(r.groups){r.omittedGroups=Math.max(0,r.groups.length-100);r.groups=r.groups.slice(0,100);}
 if(r.excluded){r.excludedCount=r.excluded.length;r.excluded=r.excluded.slice(0,100);}
 if(Array.isArray(r.duplicateRows)){r.duplicateCount=r.duplicateRows.length;r.duplicateRows=r.duplicateRows.slice(0,100);}
 if(r.method==='gp-ei-v1'){
  if(r.replay){const {traces,...replay}=r.replay;r.replay={...replay,traceCount:Array.isArray(traces)?traces.length:replay.traceCount||0};}
  r.sourceRecordCount=r.sourceRecordIds?.length??r.sourceRecordCount??0;
  delete r.sourceRows;delete r.sourceRecordIds;
  r.fullOutputArtifact='bayesian-optimization.json';
 }
 return r;
}
export function publicTask({lease_token,lease_until,principal,...t}){
 let input=t.input;
 if(input?.kind==='optimization'){
  const {candidates,...parameters}=input.parameters||{};
  input={...input,parameters:{...parameters,candidateCount:Array.isArray(candidates)?candidates.length:parameters.candidateCount||0},optimizationBinding:{bindingHash:input.optimizationBinding?.bindingHash}};
 }
 return {...t,input,result:resultSummary(t.result)};
}
export async function task(principal,projectId,id){await projectAccess(principal,projectId);const t=(await query('SELECT * FROM mcp_tasks WHERE project_id=$1 AND id=$2',[projectId,id])).rows[0];if(!t||!principal.admin&&t.principal!==principal.id)throw mcpError('无权访问该任务。',404);return publicTask(t);}
export async function tasks(principal,projectId){await projectAccess(principal,projectId);return (await query('SELECT * FROM mcp_tasks WHERE project_id=$1 AND ($2::boolean OR principal=$3) ORDER BY created_at DESC LIMIT 100',[projectId,!!principal.admin,principal.id])).rows.map(publicTask);}
export async function cancel(principal,projectId,id){await projectAccess(principal,projectId,true);await task(principal,projectId,id);await query("UPDATE mcp_tasks SET cancel_requested=TRUE,status=CASE WHEN status='queued' THEN 'cancelled' ELSE 'cancelling' END,stage='cancellation-requested',updated_at=NOW() WHERE id=$1 AND status IN ('queued','running','waiting')",[id]);await audit(principal,projectId,'task.cancel',{id});return task(principal,projectId,id);}
export async function claim(){return withTransaction(async client=>{
 // Unknown external effects are never automatically replayed after a worker crash.
 await client.query("UPDATE mcp_tasks SET status=CASE WHEN input->>'kind'='external' AND NOT (remote_task_id IS NOT NULL AND input->>'transport'='http') THEN 'unknown' ELSE 'queued' END,stage='worker-recovery',error=CASE WHEN input->>'kind'='external' AND remote_task_id IS NULL THEN '连接中断，远端结果未知；请核实后手动重新提交。' ELSE NULL END,lease_token=NULL WHERE status IN ('running','waiting','cancelling') AND lease_until<NOW()");
 await client.query("UPDATE mcp_tasks SET status='cancelled',stage='cancelled' WHERE status='queued' AND cancel_requested AND remote_task_id IS NULL");
 const t=(await client.query("SELECT * FROM mcp_tasks WHERE status='queued' ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1")).rows[0];if(!t)return null;
 t.lease_token=uid('LEASE');await client.query("UPDATE mcp_tasks SET status='running',stage='preparing',lease_token=$2,lease_until=NOW()+INTERVAL '60 seconds',updated_at=NOW() WHERE id=$1",[t.id,t.lease_token]);return t;
});}
export async function heartbeat(t,stage='running'){const r=await query("UPDATE mcp_tasks SET lease_until=NOW()+INTERVAL '60 seconds',stage=$3,updated_at=NOW() WHERE id=$1 AND lease_token=$2 AND status IN ('running','waiting') AND NOT cancel_requested RETURNING id",[t.id,t.lease_token,stage]);return !!r.rowCount;}
export async function saveRemoteTask(t,id){if(typeof id!=='string'||!id||id.length>500)throw mcpError('远端任务编号无效。');const r=await query('UPDATE mcp_tasks SET remote_task_id=$3 WHERE id=$1 AND lease_token=$2 AND lease_until>NOW()',[t.id,t.lease_token,id]);if(!r.rowCount)throw mcpError('任务租约已失效。');t.remote_task_id=id;}
export async function cancellationRequested(t){return (await query('SELECT cancel_requested FROM mcp_tasks WHERE id=$1',[t.id])).rows[0]?.cancel_requested===true;}
export async function deferRemote(t,message){await query("UPDATE mcp_tasks SET status='waiting',stage='waiting-remote',error=$3,lease_until=NOW()+INTERVAL '15 seconds',updated_at=NOW() WHERE id=$1 AND lease_token=$2 AND NOT cancel_requested",[t.id,t.lease_token,message]);}
export async function finish(t,status,result=null,error=null,files=[]){return withTransaction(async client=>{
 const current=(await client.query('SELECT * FROM mcp_tasks WHERE id=$1 AND lease_token=$2 AND lease_until>NOW() FOR UPDATE',[t.id,t.lease_token])).rows[0];if(!current)return;
 if(current.cancel_requested){status='cancelled';result={remoteCancellation:result?.remoteCancellation||'not-confirmed',notice:result?.remoteCancellation==='confirmed'?'远端已确认取消。':'平台已停止等待，远端是否停止取决于该服务。'};files=[];}
 const artifacts=[];for(const f of files){const contents=f.bytes?Buffer.from(f.bytes):Buffer.from(f.text,'utf8');if(contents.length>10_000_000)throw mcpError('成果超过大小上限。');const id=uid('MART');await client.query('INSERT INTO mcp_artifacts(id,project_id,task_id,name,media_type,contents,sha256) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,t.project_id,t.id,f.name,f.mediaType,contents,digest(contents)]);artifacts.push({id,name:f.name,mediaType:f.mediaType});}
 await client.query('UPDATE mcp_tasks SET status=$3,stage=$3,result=$4,error=$5,lease_token=NULL,lease_until=NULL,updated_at=NOW() WHERE id=$1 AND lease_token=$2',[t.id,t.lease_token,status,result?{...result,artifacts}:null,error]);
 await client.query('INSERT INTO mcp_audit(principal,project_id,action,detail) VALUES($1,$2,$3,$4)',[t.principal,t.project_id,`task.${status}`,{id:t.id}]);
});}
export async function artifacts(principal,projectId){await projectAccess(principal,projectId);return (await query('SELECT a.id,a.task_id,a.name,a.media_type,a.sha256,a.created_at,octet_length(a.contents) AS bytes FROM mcp_artifacts a JOIN mcp_tasks t ON t.id=a.task_id WHERE a.project_id=$1 AND ($2::boolean OR t.principal=$3) ORDER BY a.created_at DESC LIMIT 200',[projectId,!!principal.admin,principal.id])).rows;}
export async function artifact(principal,projectId,id){await projectAccess(principal,projectId);const a=(await query('SELECT a.* FROM mcp_artifacts a JOIN mcp_tasks t ON t.id=a.task_id WHERE a.id=$1 AND a.project_id=$2 AND ($3::boolean OR t.principal=$4)',[id,projectId,!!principal.admin,principal.id])).rows[0];if(!a)throw mcpError('成果不可访问。',404);return a;}
