import * as repo from '../repositories/mcp-repository.mjs';
import {query,withTransaction} from '../repositories/database.mjs';
import {mcpError,digest,validateSchema,safeError} from './mcp-policy.mjs';
import {discoverTools,callExternal,cancelRemoteTask} from './mcp-client.mjs';
import {analyzeRows,analysisFiles} from './mcp-analysis.mjs';
import {externalArtifacts} from './mcp-artifacts.mjs';
import {analyzeExperiments,experimentFiles} from './experimental-results.mjs';
import {prepareOptimization,runPlatformOptimization,optimizationFiles,prepareOptimizationFeedback} from './bayesian-optimization.mjs';

export async function testConnection(principal,id){
 if(!principal.admin)throw mcpError('仅管理员可检查连接。',403);const c=await repo.connection(id);
 try{const tools=await discoverTools(c,{signal:AbortSignal.timeout(30000)});await repo.audit(principal,null,'connection.discovered',{id,count:tools.length});return repo.discovered(id,tools,'ready',null,c.revision);}
 catch(error){const current=await repo.connection(id);if(current.revision!==c.revision)throw error;if(current.auth_mode==='oauth'&&current.oauth_state?.url)return repo.discovered(id,c.tools,'authorization-required',null,c.revision);await repo.discovered(id,c.tools,'failed',safeError(error),c.revision);throw error;}
}
export async function availableTools(principal,projectId){await repo.projectAccess(principal,projectId);return (await repo.connections()).filter(c=>c.enabled&&c.project_ids.includes(projectId)).flatMap(c=>c.tools.filter(t=>c.approvals[t.name]?.fingerprint===t.fingerprint).map(t=>({connectionId:c.id,server:c.name,name:t.name,description:t.description,inputSchema:t.inputSchema,fingerprint:t.fingerprint,...c.approvals[t.name]})));}
export async function submitAnalysis(principal,projectId,input){
 await repo.projectAccess(principal,projectId,true);
 const kind=input.kind||'builtin',d=input.datasetId?await repo.dataset(principal,projectId,input.datasetId):null;
 let bound={kind,datasetId:d?.id||null,datasetHash:d?.sha256||null};
 if(kind==='experimental'){
  if(!d||d.provenance?.kind!=='experimental-results')throw mcpError('请先导入实验汇总。');
  analyzeExperiments(d.data);
 }else if(kind==='optimization'){
  const prepared=prepareOptimization(d,input.parameters);
  bound={...bound,parameters:structuredClone(input.parameters),optimizationBinding:{bindingHash:prepared.bindingHash,coreInput:prepared.coreInput,metadata:prepared.metadata}};
 }else if(kind==='builtin'){
  if(!d)throw mcpError('请先选择分析数据。');
  const parameters={groupColumn:input.parameters?.groupColumn,valueColumn:input.parameters?.valueColumn,unit:input.parameters?.unit||'percent'};
  analyzeRows(d.data,parameters);bound={...bound,parameters};
 }else if(kind==='external'){
  const c=await repo.connection(input.connectionId),t=c.tools.find(t=>t.name===input.tool),a=c.approvals[input.tool];
  if(!c.enabled||!c.project_ids.includes(projectId)||!t||!a||a.fingerprint!==t.fingerprint)throw mcpError('此项目没有该工具的有效授权。',403);
  if(input.automatic&&(!a.automatic||a.effect==='write'))throw mcpError('该工具需要在工具面板中明确调用。',403);
  const args=structuredClone(input.arguments||{});if(a.rowParameter){if(!d)throw mcpError('该工具需要选择数据集。');args[a.rowParameter]=d.data;}
  if(!a.rowParameter&&d)throw mcpError('此工具尚未配置数据行参数映射。');validateSchema(t.inputSchema,args);
  if(JSON.stringify(args).length>8_000_000)throw mcpError('工具输入过大。');
  bound={...bound,connectionId:c.id,transport:c.transport,tool:t.name,fingerprint:t.fingerprint,connectionRevision:c.revision,arguments:input.arguments||{},rowParameter:a.rowParameter,effect:a.effect};
 }else throw mcpError('未知分析类型。');
 return repo.enqueue(principal,projectId,bound,input.requestKey);
}
export async function recordOptimizationFeedback(principal,projectId,datasetId,input){
 await repo.projectAccess(principal,projectId,true);
 if(typeof input?.taskId!=='string'||!input.taskId||input.taskId.length>200)throw mcpError('Select a completed recommendation run.');
 if(input.requestKey!==undefined&&(typeof input.requestKey!=='string'||!input.requestKey||input.requestKey.length>150))throw mcpError('The feedback request key must be a nonempty string of at most 150 characters.');
 const dataset=await repo.dataset(principal,projectId,datasetId),task=await repo.task(principal,projectId,input.taskId),submission=prepareOptimizationFeedback(dataset,task,input);
 // The same transaction serializes partial submissions, creates the cumulative
 // immutable version and binds every request key even when an existing version is reused.
 return withTransaction(async client=>{
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',[`optimization-feedback:${projectId}:${task.id}`]);
  if(input.requestKey){
   const event=(await client.query("SELECT detail FROM mcp_audit WHERE project_id=$1 AND action='optimization.feedback-recorded' AND detail->>'taskId'=$2 AND detail->>'requestKey'=$3 ORDER BY id LIMIT 1",[projectId,task.id,input.requestKey])).rows[0];
   if(event){
    if(event.detail.submissionHash!==submission.submissionHash)throw mcpError('This feedback request key was already used with different measurements.',409);
    const existing=(await client.query('SELECT id,name,sha256,jsonb_array_length(data) AS rows FROM mcp_datasets WHERE project_id=$1 AND id=$2',[projectId,event.detail.datasetId])).rows[0];
    if(!existing)throw mcpError('The saved feedback version is unavailable.',409);
    return {dataset:existing,taskId:task.id,addedCount:event.detail.addedCount};
   }
  }
  const previous=(await client.query("SELECT * FROM mcp_datasets WHERE project_id=$1 AND provenance->>'sourceType'='optimization-feedback' AND provenance->>'recommendationTaskId'=$2 ORDER BY created_at,id",[projectId,task.id])).rows;
  const prepared=prepareOptimizationFeedback(dataset,task,input,previous);
  const next=await repo.addExperimentalDatasetInTransaction(client,principal,projectId,prepared);
  await client.query('INSERT INTO mcp_audit(principal,project_id,action,detail) VALUES($1,$2,$3,$4)',[principal.id,projectId,'optimization.feedback-recorded',{taskId:task.id,parentDatasetId:dataset.id,datasetId:next.id,addedCount:prepared.addedCount,feedbackHash:prepared.provenance.feedbackHash,submissionHash:prepared.submissionHash,requestKey:input.requestKey||null}]);
  return {dataset:next,taskId:task.id,addedCount:prepared.addedCount};
 });
}
async function taskPrincipal(t){
 if(t.principal.startsWith('admin:'))return {id:t.principal,admin:true};
 const p=(await query('SELECT id,project_ids,scopes FROM mcp_tokens WHERE id=$1 AND NOT revoked AND expires_at>NOW()',[t.principal])).rows[0];if(!p)throw mcpError('调用令牌已撤销或过期。',403);return p;
}
export async function executeMcpTask(t,{signal:parentSignal}={}){
 const controller=new AbortController(),signal=parentSignal?AbortSignal.any([parentSignal,controller.signal]):controller.signal;let stage='validating';
 const timer=setInterval(()=>repo.heartbeat(t,stage).then(ok=>{if(!ok)controller.abort();}).catch(()=>controller.abort()),2000);timer.unref();
 try{
  const p=await taskPrincipal(t);await repo.projectAccess(p,t.project_id,true);signal.throwIfAborted();
  const d=t.input.datasetId?await repo.dataset(p,t.project_id,t.input.datasetId):null;if(d&&d.sha256!==t.input.datasetHash)throw mcpError('输入数据版本已变化。',409);
  if(!await repo.heartbeat(t,stage)){controller.abort();signal.throwIfAborted();}
  let result,files;
  if(t.input.kind==='experimental'){
   stage='computing';result=analyzeExperiments(d.data);files=experimentFiles(d.data,result);
  }else if(t.input.kind==='optimization'){
   stage='computing';result=await runPlatformOptimization(d,t.input.parameters,t.input.optimizationBinding,{signal});files=optimizationFiles(result);
  }else if(t.input.kind==='builtin'){
   stage='computing';result=analyzeRows(d.data,t.input.parameters);files=analysisFiles(result);
  }else{
   const c=await repo.connection(t.input.connectionId);if(!c.project_ids.includes(t.project_id)||c.revision!==t.input.connectionRevision)throw mcpError('服务权限或配置已变化，请重新提交。',409);
   const args=structuredClone(t.input.arguments);if(t.input.rowParameter)args[t.input.rowParameter]=d.data;
   stage='calling-external';await repo.audit(p,t.project_id,'external.dispatched',{taskId:t.id,connectionId:c.id,tool:t.input.tool,datasetId:d?.id,inputHash:digest(args)});
   const called=await callExternal(c,{...t.input,arguments:args},{signal,remoteTaskId:t.remote_task_id,onTask:id=>repo.saveRemoteTask(t,id),onprogress:()=>{stage='external-progress';}});
   result={...called,verification:{status:'needs-review',scientificConclusion:'not-verified'},inputHash:digest(args),toolFingerprint:t.input.fingerprint};
   // Never execute returned HTML/code or fetch remote resource links automatically.
   files=[{name:'external-result.json',mediaType:'application/json',text:JSON.stringify(result,null,2)},...externalArtifacts(called.output)];
   if(c.transport==='stdio'&&['example-analysis','local-analysis'].includes(c.endpoint)&&d&&t.input.tool==='analyze_yields'){
    const expected=analyzeRows(d.data,args),actual=called.output.structuredContent;
    if(digest(actual)!==digest(expected))throw mcpError('示例分析结果复算不一致。');
    result={...result,analysis:expected,verification:expected.verification};files.push(...analysisFiles(expected));
   }
  }
  signal.throwIfAborted();await repo.finish(t,'completed',result,null,files);
 }catch(e){
  const cancelled=await repo.cancellationRequested(t);
  if(cancelled){let confirmed=false;if(t.remote_task_id&&t.input.transport==='http'){try{confirmed=await cancelRemoteTask(await repo.connection(t.input.connectionId),t.remote_task_id);}catch{}}await repo.finish(t,'cancelled',{remoteCancellation:confirmed?'confirmed':'not-confirmed'});}
  else if(!e.remoteTerminal&&t.remote_task_id&&t.input.transport==='http'&&(signal.aborted||e.pending||e.dispatched)&&Date.now()-new Date(t.created_at).getTime()<Math.max(60000,Number(process.env.AUTO_R_MCP_REMOTE_MAX_AGE_MS)||86400000))await repo.deferRemote(t,e.pending?e.message:'连接中断，将按远端任务编号继续查询，不会重新提交。');
  else await repo.finish(t,e.remoteTerminal?'failed':e.dispatched||signal.aborted&&t.input.kind==='external'?'unknown':signal.aborted?'cancelled':'failed',null,signal.aborted?'平台停止等待；外部执行结果请另行核实。':safeError(e));
 }
 finally{clearInterval(timer);}
}
export function startMcpLoop(){let stopping=false,polling=false;const active=new Set(),controller=new AbortController();const concurrency=Math.max(1,Math.min(4,Number(process.env.AUTO_R_MCP_CONCURRENCY)||2));
 const poll=async()=>{if(stopping||polling)return;polling=true;try{while(!stopping&&active.size<concurrency){const t=await repo.claim();if(!t)break;const promise=executeMcpTask(t,{signal:controller.signal}).catch(()=>{}).finally(()=>active.delete(promise));active.add(promise);}}catch(e){console.error('MCP worker:',e.code||e.name);}finally{polling=false;}};
 const timer=setInterval(poll,1000);timer.unref();void poll();return async()=>{stopping=true;clearInterval(timer);controller.abort();await Promise.allSettled([...active]);};
}
