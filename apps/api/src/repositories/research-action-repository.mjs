import crypto from 'node:crypto';
import {query,withTransaction} from './database.mjs';
import {getResearchProgress} from './research-progress-repository.mjs';
import {currentResearchActionInput} from '../services/research-action-policy.mjs';
import {DATA_ACTION_VERSION} from '../services/research-data-action.mjs';
import {SOURCE_ACTION_VERSION} from '../services/research-source-action.mjs';
import {COMPUTATION_ACTION_VERSION,validateComputationActionResult} from '../services/research-computation-action.mjs';
import {assertCurrentHybridSources} from '../services/hybrid-chunk-service.mjs';
import {currentProjectChunks} from './chunk-dense-repository.mjs';
import {verifyLiteratureEntryContext} from '../services/literature-graph-service.mjs';
async function active(client,projectId){const r=(await client.query("SELECT p.id FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox'",[projectId])).rows[0];if(!r)throw new Error('Select an active research project');}
export async function queueResearchAction(projectId,{expectedVersion,contextHash}={},automatic=false){
 const progress=await getResearchProgress(projectId);await active({query},projectId);
 if(!automatic&&(progress.version!==expectedVersion||progress.context.contextHash!==contextHash))throw new Error('研究计划已更新，请刷新后再运行。');
 const prepared=currentResearchActionInput(progress);
 if(!prepared){if(automatic)return null;throw new Error('当前行动尚无可执行的资料核查输入，或正在等待／已暂停。');}
 return withTransaction(async client=>{
  return queuePreparedResearchAction(client,projectId,progress,prepared,automatic);
 });
}
export async function queuePreparedResearchAction(client,projectId,progress,prepared,automatic=true){
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`research-progress:${projectId}`]);
  await active(client,projectId);
  const fresh=currentResearchActionInput(await getResearchProgress(projectId));
  if(fresh?.inputHash!==prepared.inputHash){if(automatic)return null;throw new Error('研究计划已更新，请刷新后再运行。');}
  const kind=prepared.input.version===COMPUTATION_ACTION_VERSION?'compute':prepared.input.version===SOURCE_ACTION_VERSION?'read-source':prepared.input.version===DATA_ACTION_VERSION?'analyze-data':'measurement-check';
  const inserted=(await client.query('INSERT INTO research_action_runs(id,project_id,plan_version,input_hash,kind,state,input) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(project_id,input_hash) DO NOTHING RETURNING *',[`ACT-${crypto.randomUUID()}`,projectId,progress.version,prepared.inputHash,kind,'queued',prepared.input])).rows[0];
  if(inserted){await client.query("INSERT INTO research_action_events(action_id,state) VALUES($1,'queued')",[inserted.id]);return inserted;}
  if(!automatic){const retried=(await client.query("UPDATE research_action_runs SET state='queued',attempts=0,error_code=NULL,result=NULL,updated_at=NOW() WHERE project_id=$1 AND input_hash=$2 AND state IN ('failed','cancelled','stale') RETURNING *",[projectId,prepared.inputHash])).rows[0];if(retried){await client.query("INSERT INTO research_action_events(action_id,state,detail) VALUES($1,'queued','{\"reason\":\"explicit-retry\"}')",[retried.id]);return retried;}}
  return (await client.query('SELECT * FROM research_action_runs WHERE project_id=$1 AND input_hash=$2',[projectId,prepared.inputHash])).rows[0];
}
export async function listResearchActions(projectId){
 const p=(await query('SELECT id,mode FROM projects WHERE id=$1',[projectId])).rows[0];if(!p)throw new Error('Project not found');if(p.mode==='public-sandbox')return [];
 const rows=(await query("SELECT id,kind,state,plan_version,input_hash,input->>'stageQuestion' AS stage_question,result,error_code,created_at,updated_at FROM research_action_runs WHERE project_id=$1 ORDER BY created_at DESC LIMIT 30",[projectId])).rows;
 if(!rows.some(r=>r.result))return rows;
 const current=await getResearchProgress(projectId);
 const results=rows.map(r=>({...r,resultCurrent:r.result?r.result.sourceContextHash===current.context.contextHash&&r.stage_question===current.state.stageQuestion:null}));
 for(const r of results)if(r.kind==='analyze-data'&&r.result&&r.result.version!==DATA_ACTION_VERSION){r.resultCurrent=false;r.resultCurrentReason='analysis-policy-updated';}
 for(const r of results)if(r.kind==='compute'&&r.result&&r.result.version!==COMPUTATION_ACTION_VERSION){r.resultCurrent=false;r.resultCurrentReason='computation-policy-updated';}
 for(const r of results)if(r.resultCurrent&&r.result?.sources?.some(s=>s.evidenceUnits?.some(u=>u.graphContext))){try{await verifyLiteratureEntryContext(projectId,r.result.sources);}catch(error){if(error.code!=='PAPER_SOURCE_CHANGED')throw error;r.resultCurrent=false;}}
 return results;
}
export async function cancelResearchAction(projectId,id){return withTransaction(async client=>{await active(client,projectId);const row=(await client.query("UPDATE research_action_runs SET state='cancelled',lease_token=NULL,lease_until=NULL,updated_at=NOW() WHERE id=$1 AND project_id=$2 AND state IN ('queued','running') RETURNING id",[id,projectId])).rows[0];if(row)await client.query("INSERT INTO research_action_events(action_id,state) VALUES($1,'cancelled')",[id]);return {cancelled:!!row};});}
export async function claimResearchAction(){return withTransaction(async client=>{
 const exhausted=await client.query("UPDATE research_action_runs SET state='failed',lease_token=NULL,lease_until=NULL,error_code='ACTION_ATTEMPTS_EXHAUSTED',updated_at=NOW() WHERE state='running' AND lease_until<NOW() AND attempts>=3 RETURNING id");for(const r of exhausted.rows)await client.query("INSERT INTO research_action_events(action_id,state) VALUES($1,'failed')",[r.id]);
 const row=(await client.query(`SELECT a.id FROM research_action_runs a JOIN projects p ON p.id=a.project_id JOIN research_programs g ON g.id=p.program_id
 WHERE p.status='active' AND g.status='active' AND p.mode<>'public-sandbox' AND (a.state='queued' OR (a.state='running' AND a.lease_until<NOW())) AND a.attempts<3 ORDER BY a.created_at FOR UPDATE OF a SKIP LOCKED LIMIT 1`)).rows[0];if(!row)return null;
 const job=(await client.query("UPDATE research_action_runs SET state='running',attempts=attempts+1,lease_token=$2,lease_until=NOW()+INTERVAL '1 minute',updated_at=NOW() WHERE id=$1 RETURNING *",[row.id,crypto.randomUUID()])).rows[0];await client.query("INSERT INTO research_action_events(action_id,state) VALUES($1,'running')",[job.id]);return job;
});}
export async function researchActionAlive(job){return !!(await query("SELECT a.id FROM research_action_runs a JOIN projects p ON p.id=a.project_id JOIN research_programs g ON g.id=p.program_id WHERE a.id=$1 AND a.lease_token=$2 AND a.state='running' AND a.lease_until>NOW() AND p.status='active' AND g.status='active'",[job.id,job.lease_token])).rowCount;}
export async function deferResearchActionForShutdown(job){return withTransaction(async client=>{
 const row=(await client.query("UPDATE research_action_runs SET state=CASE WHEN attempts>=3 THEN 'failed' ELSE 'queued' END,lease_token=NULL,lease_until=NULL,error_code=CASE WHEN attempts>=3 THEN 'ACTION_ATTEMPTS_EXHAUSTED' ELSE 'ACTION_SERVICE_STOPPING' END,updated_at=NOW() WHERE id=$1 AND lease_token=$2 AND state='running' RETURNING id,state",[job.id,job.lease_token])).rows[0];
 if(row)await client.query("INSERT INTO research_action_events(action_id,state,detail) VALUES($1,$2,'{\"reason\":\"service-stopping\"}')",[row.id,row.state]);return !!row;
});}
export async function checkpointResearchAction(job,snapshot){
 const saved=await query("UPDATE research_action_runs SET resume_state=$3,updated_at=NOW() WHERE id=$1 AND lease_token=$2 AND state='running' AND lease_until>NOW() RETURNING id",[job.id,job.lease_token,snapshot]);
 if(!saved.rowCount)throw new Error('Research action stopped before retrieval checkpoint');
}
export async function finishResearchAction(job,state,result=null,error=null){return withTransaction(async client=>{
 if(!['completed','failed','stale'].includes(state))throw new Error('Invalid action outcome');
 await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`research-progress:${job.project_id}`]);
 const permitted=(await client.query("SELECT p.id FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox' FOR SHARE OF p,g",[job.project_id])).rows.length;
 if(!permitted){state='stale';result=null;error='ACTION_PROJECT_INACTIVE';}
 if(state==='completed'){
  const current=currentResearchActionInput(await getResearchProgress(job.project_id));
  if(current?.inputHash!==job.input_hash){state='stale';result=null;error='ACTION_INPUT_CHANGED';}
  else if(current.input.version===COMPUTATION_ACTION_VERSION){try{validateComputationActionResult(current.input,result);}catch{state='failed';result=null;error='COMPUTATION_RESULT_BINDING_INVALID';}}
  else if(result?.version===SOURCE_ACTION_VERSION){try{await assertCurrentHybridSources(job.project_id,result.sources,(p,scope)=>currentProjectChunks(p,scope,client),client);}catch(cause){if(cause.code!=='PAPER_SOURCE_CHANGED')throw cause;state='stale';result=null;error='PAPER_SOURCE_CHANGED';}}
 }
 const row=(await client.query('UPDATE research_action_runs SET state=$3,result=$4,error_code=$5,lease_token=NULL,lease_until=NULL,updated_at=NOW() WHERE id=$1 AND lease_token=$2 AND state=$6 AND lease_until>NOW() RETURNING id',[job.id,job.lease_token,state,result,error,'running'])).rows[0];
 if(row)await client.query('INSERT INTO research_action_events(action_id,state) VALUES($1,$2)',[job.id,state]);return !!row;
});}
