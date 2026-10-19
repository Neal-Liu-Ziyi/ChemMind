import crypto from 'node:crypto';
import {query,withTransaction} from './database.mjs';
import {assertChatProject} from './research-chat-repository.mjs';
import {categoryInputHash} from '../services/substrate-exploration-policy.mjs';
import {markSubstrateEvidenceAvailability} from '../services/substrate-evidence-service.mjs';

const id=prefix=>`${prefix}-${crypto.randomUUID()}`;
const runView=r=>r?{id:r.id,projectId:r.project_id,originJobId:r.origin_job_id,version:r.version,parentId:r.parent_id,contract:r.contract,status:r.status,budget:{calls:r.used_calls,tokens:r.used_tokens,maxCalls:r.max_calls,maxTokens:r.max_tokens},createdAt:r.created_at,updatedAt:r.updated_at}:null;
const taskView=t=>({id:t.id,category:t.category,state:t.state,round:t.round,result:t.result,error:t.error,updatedAt:t.updated_at});
const stopped=()=>Object.assign(new Error('分类探索已暂停或范围已更新。'),{code:'SUBSTRATE_LEASE_LOST'});
async function lockProject(client,projectId){
 await client.query("SELECT pg_advisory_xact_lock(hashtextextended('auto-r:recycle-bin',0))");
 await assertChatProject(projectId,client,true);
 if(!(await client.query("SELECT p.id FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND g.status='active'",[projectId])).rowCount)throw new Error('所属研究计划已停用，不能启动或调整探索。');
 await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[`substrates:${projectId}`]);
}
export async function latestSubstrateExploration(projectId){
 const {rows}=await query('SELECT * FROM substrate_explorations WHERE project_id=$1 ORDER BY version DESC LIMIT 1',[projectId]);
 if(!rows.length)return null;
 const tasks=await query('SELECT * FROM substrate_exploration_tasks WHERE run_id=$1 ORDER BY id',[rows[0].id]);
 return {...runView(rows[0]),tasks:tasks.rows.map(taskView)};
}
export async function getSubstrateExploration(projectId,runId){
 await assertChatProject(projectId);
 const {rows}=await query('SELECT * FROM substrate_explorations WHERE id=$1 AND project_id=$2',[runId,projectId]);
 if(!rows.length)throw new Error('本项目中没有此分类探索。');
 const tasks=await query('SELECT * FROM substrate_exploration_tasks WHERE run_id=$1 ORDER BY category->>\'id\'',[runId]);
 const candidates=await query(`SELECT c.id,c.molecule,o.observation,o.task_id FROM substrate_candidate_observations o
 JOIN substrate_candidates c ON c.id=o.candidate_id JOIN substrate_exploration_tasks t ON t.id=o.task_id WHERE t.run_id=$1 AND c.project_id=$2 ORDER BY c.created_at,c.id`,[runId,projectId]);
 const successor=rows[0].status==='superseded'?(await query('SELECT id FROM substrate_explorations WHERE project_id=$1 AND origin_job_id=$2 AND version>$3 ORDER BY version DESC LIMIT 1',[projectId,rows[0].origin_job_id,rows[0].version])).rows[0]:null;
 const scheme=(await query('SELECT id FROM research_schemes WHERE project_id=$1 AND exploration_id=$2 ORDER BY version DESC LIMIT 1',[projectId,runId])).rows[0];
 return {...runView(rows[0]),schemeId:scheme?.id||null,successorId:successor?.id||null,tasks:tasks.rows.map(taskView),candidates:await markSubstrateEvidenceAvailability(projectId,candidates.rows.map(r=>({...r.molecule,...r.observation,id:r.id,taskId:r.task_id,fingerprint:undefined})))};
}
export async function selectedSubstrateContext(projectId,candidateId){
 if(!candidateId)return null;
 const {rows}=await query(`SELECT c.id,c.molecule,o.observation,r.contract,r.version FROM substrate_candidates c
 JOIN substrate_candidate_observations o ON o.candidate_id=c.id JOIN substrate_exploration_tasks t ON t.id=o.task_id JOIN substrate_explorations r ON r.id=t.run_id
 WHERE c.project_id=$1 AND c.id=$2 ORDER BY r.version DESC LIMIT 1`,[projectId,candidateId]);
 if(!rows.length)throw new Error('所选底物不在当前项目中。');
 const r=rows[0],c=(await markSubstrateEvidenceAvailability(projectId,[{...r.molecule,...r.observation}]))[0];
 return {id:r.id,name:c.name,smiles:c.canonicalSmiles,verification:c.verification,rationale:c.rationale,uncertainty:c.uncertainty,evidence:c.evidence,contract:r.contract,version:r.version};
}
export async function createSubstrateExploration(projectId,{originJobId,requestKey,contract,affectedCategories=[],parentId=null}){
 if(contract.missingEssentials?.length)throw new Error('关键范围尚未明确，不能启动探索。');
 return withTransaction(async client=>{
  await lockProject(client,projectId);
  const existing=await client.query('SELECT * FROM substrate_explorations WHERE project_id=$1 AND request_key=$2',[projectId,requestKey]);
  if(existing.rowCount)return runView(existing.rows[0]);
  const job=await client.query('SELECT id FROM research_chat_jobs WHERE id=$1 AND project_id=$2 AND NOT cancel_requested',[originJobId,projectId]);
  if(!job.rowCount)throw new Error('原始对话已停止或不属于当前项目。');
  const latest=(await client.query('SELECT * FROM substrate_explorations WHERE project_id=$1 ORDER BY version DESC LIMIT 1 FOR UPDATE',[projectId])).rows[0];
  if((latest?.id||null)!==parentId)throw new Error('探索范围已有更新，请使用当前版本重新调整。');
  const runId=id('SUBRUN'),version=(latest?.version||0)+1;
  const result=await client.query(`INSERT INTO substrate_explorations(id,project_id,origin_job_id,request_key,version,parent_id,contract,status,max_calls) VALUES($1,$2,$3,$4,$5,$6,$7,'active',$8) RETURNING *`,[runId,projectId,originJobId,requestKey,version,parentId,contract,Math.max(20,contract.categories.length*(contract.repairRounds+1)*2)]);
  if(latest){
   await client.query("UPDATE substrate_explorations SET status='superseded',updated_at=NOW() WHERE id=$1",[latest.id]);
   await client.query("UPDATE substrate_exploration_tasks SET state='queued',lease_token=NULL,lease_until=NULL WHERE run_id=$1 AND state='running'",[latest.id]);
  }
  for(const category of contract.categories){
   const taskId=id('SUBTASK'),inputHash=categoryInputHash(contract,category);
   const sameSettings=latest?.contract.targetPerCategory===contract.targetPerCategory&&latest?.contract.repairRounds===contract.repairRounds;
   const same=parentId?(await client.query('SELECT * FROM substrate_exploration_tasks WHERE run_id=$1 AND input_hash=$2',[parentId,inputHash])).rows[0]:null;
   const retain=same&&sameSettings&&!affectedCategories.includes(category.id);
   const checkpoint=retain?same.checkpoint:same?{history:same.checkpoint.history||[]}:{};
   await client.query(`INSERT INTO substrate_exploration_tasks(id,run_id,category,input_hash,state,round,result,checkpoint) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,[taskId,runId,category,inputHash,retain?same.state:'queued',retain?same.round:0,same?.result||{},checkpoint]);
   // Unchanged and locally extended categories keep their observations. A new
   // chemical target or source scope must not inherit old applicability claims.
   if(same)await client.query('INSERT INTO substrate_candidate_observations(task_id,candidate_id,observation) SELECT $1,candidate_id,observation FROM substrate_candidate_observations WHERE task_id=$2',[taskId,same.id]);
  }
  await refreshRun(client,runId);
  return runView((await client.query('SELECT * FROM substrate_explorations WHERE id=$1',[runId])).rows[0]);
 });
}
async function refreshRun(client,runId){
 await client.query(`UPDATE substrate_explorations r SET status='completed',updated_at=NOW() WHERE r.id=$1 AND status='active' AND NOT EXISTS(SELECT 1 FROM substrate_exploration_tasks t WHERE t.run_id=r.id AND t.state IN ('queued','running'))`,[runId]);
}
export async function controlSubstrateExploration(projectId,runId,{action,categoryId,expectedVersion}){
 return withTransaction(async client=>{
  await lockProject(client,projectId);
  const r=(await client.query('SELECT * FROM substrate_explorations WHERE project_id=$1 AND id=$2 FOR UPDATE',[projectId,runId])).rows[0];
  if(!r||r.version!==expectedVersion||r.status==='superseded')throw new Error('任务版本已改变，请刷新后操作。');
  if(!['pause','resume','retry','continue'].includes(action))throw new Error('未知操作。');
  if(action==='pause'){
   await client.query("UPDATE substrate_explorations SET status='paused',updated_at=NOW() WHERE id=$1",[runId]);
   await client.query("UPDATE substrate_exploration_tasks SET state='queued',lease_token=NULL,lease_until=NULL WHERE run_id=$1 AND state='running'",[runId]);
  }else{
   if(action==='retry'||action==='continue'){
    if(!r.contract.categories.some(c=>c.id===categoryId))throw new Error('请选择当前任务中的类别。');
    // Failed work resumes its durable checkpoint. An explicit extension starts
    // a fresh round, retaining prior sources and candidate observations.
    await client.query(`UPDATE substrate_exploration_tasks SET state='queued',error=NULL,attempts=0,
     round=round+CASE WHEN $3='continue' THEN 1 ELSE 0 END,
     checkpoint=CASE WHEN $3='continue' THEN jsonb_build_object('history',COALESCE(checkpoint->'history','[]'::jsonb),'extensionEnd',round+1+$4) ELSE checkpoint END,
     lease_token=NULL,lease_until=NULL,updated_at=NOW() WHERE run_id=$1 AND category->>'id'=$2 AND state NOT IN ('queued','running')`,[runId,categoryId,action,r.contract.repairRounds]);
   }
   await client.query(`UPDATE substrate_explorations SET status='active',max_calls=CASE WHEN used_calls>=max_calls THEN max_calls+20 ELSE max_calls END,
    max_tokens=CASE WHEN used_tokens+16000>max_tokens THEN max_tokens+100000 ELSE max_tokens END,updated_at=NOW() WHERE id=$1`,[runId]);
  }
  return {id:runId};
 });
}
export async function claimSubstrateTask(){
 return withTransaction(async client=>{
  await client.query(`UPDATE substrate_exploration_tasks SET state='failed',error='任务反复中断，请单独重试此类别。',lease_token=NULL WHERE state='running' AND lease_until<NOW() AND attempts>=3`);
  await client.query(`UPDATE substrate_explorations r SET status='completed',updated_at=NOW() WHERE status='active' AND NOT EXISTS(SELECT 1 FROM substrate_exploration_tasks t WHERE t.run_id=r.id AND t.state IN ('queued','running'))`);
  const picked=(await client.query(`SELECT t.id FROM substrate_exploration_tasks t JOIN substrate_explorations r ON r.id=t.run_id JOIN projects p ON p.id=r.project_id JOIN research_programs g ON g.id=p.program_id
   WHERE r.status='active' AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox' AND (t.state='queued' OR (t.state='running' AND t.lease_until<NOW()))
   AND NOT EXISTS(SELECT 1 FROM substrate_exploration_tasks a WHERE a.run_id=t.run_id AND a.id<>t.id AND a.state='running' AND a.lease_until>NOW())
   ORDER BY CASE WHEN t.state='running' THEN 0 WHEN t.checkpoint<>'{}'::jsonb THEN 1 ELSE 2 END,t.round,t.updated_at FOR UPDATE OF r,t SKIP LOCKED LIMIT 1`)).rows[0];
  if(!picked)return null;
  const t=(await client.query(`UPDATE substrate_exploration_tasks SET state='running',attempts=attempts+1,lease_token=$2,lease_until=NOW()+INTERVAL '2 minutes',updated_at=NOW() WHERE id=$1 RETURNING *`,[picked.id,crypto.randomUUID()])).rows[0];
  const r=(await client.query('SELECT * FROM substrate_explorations WHERE id=$1',[t.run_id])).rows[0];
  return {...t,run:runView(r)};
 });
}
async function assertLease(client,task){
 const r=await client.query(`SELECT t.id FROM substrate_exploration_tasks t JOIN substrate_explorations r ON r.id=t.run_id JOIN projects p ON p.id=r.project_id JOIN research_programs g ON g.id=p.program_id
 WHERE t.id=$1 AND t.lease_token=$2 AND t.state='running' AND r.status='active' AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox' FOR UPDATE OF r,t`,[task.id,task.lease_token]);
 if(!r.rowCount)throw stopped();
}
export async function heartbeatSubstrateTask(task){
 const r=await query(`UPDATE substrate_exploration_tasks t SET lease_until=NOW()+INTERVAL '2 minutes' FROM substrate_explorations r,projects p,research_programs g
 WHERE t.id=$1 AND t.lease_token=$2 AND t.state='running' AND r.id=t.run_id AND r.status='active' AND p.id=r.project_id AND p.status='active' AND g.id=p.program_id AND g.status='active' RETURNING t.id`,[task.id,task.lease_token]);return !!r.rowCount;
}
export async function saveSubstrateCheckpoint(task,checkpoint){
 return withTransaction(async client=>{await assertLease(client,task);await client.query('UPDATE substrate_exploration_tasks SET checkpoint=$2,updated_at=NOW() WHERE id=$1',[task.id,checkpoint]);});
}
export async function reserveSubstrateCall(task,checkpoint){
 return withTransaction(async client=>{
  await assertLease(client,task);
  const r=(await client.query('SELECT * FROM substrate_explorations WHERE id=$1',[task.run_id])).rows[0];
  if(r.used_calls>=r.max_calls||r.used_tokens+16000>r.max_tokens){
   await client.query("UPDATE substrate_explorations SET status='awaiting-budget',updated_at=NOW() WHERE id=$1",[r.id]);
   await client.query("UPDATE substrate_exploration_tasks SET state='queued',lease_token=NULL,lease_until=NULL WHERE id=$1",[task.id]);
   return false;
  }
  await client.query('UPDATE substrate_explorations SET used_calls=used_calls+1,used_tokens=used_tokens+16000 WHERE id=$1',[r.id]);
  await client.query('UPDATE substrate_exploration_tasks SET checkpoint=$2 WHERE id=$1',[task.id,checkpoint]);return true;
 });
}
export async function finishSubstrateCall(task,checkpoint,tokens){
 return withTransaction(async client=>{await assertLease(client,task);await client.query('UPDATE substrate_explorations SET used_tokens=GREATEST(0,used_tokens-16000+$2),updated_at=NOW() WHERE id=$1',[task.run_id,Math.max(0,Math.ceil(tokens||16000))]);await client.query('UPDATE substrate_exploration_tasks SET checkpoint=$2 WHERE id=$1',[task.id,checkpoint]);});
}
export async function taskCandidates(task){return (await query(`SELECT c.id,c.molecule,o.observation FROM substrate_candidate_observations o JOIN substrate_candidates c ON c.id=o.candidate_id WHERE o.task_id=$1 AND c.project_id=$2`,[task.id,task.run.projectId])).rows.map(r=>({...r.molecule,...r.observation,id:r.id}));}
export async function completeSubstrateRound(task,candidates,result,checkpoint,{repair=false}={}){
 return withTransaction(async client=>{
  await assertLease(client,task);
  for(const c of candidates){
   const {identityKey,canonicalSmiles,rawSmiles,svg,fingerprint,scaffold,...observation}=c;
   const molecule={identityKey,canonicalSmiles,rawSmiles,svg,fingerprint,scaffold};
   const row=(await client.query(`INSERT INTO substrate_candidates(id,project_id,identity_key,molecule) VALUES($1,$2,$3,$4) ON CONFLICT(project_id,identity_key) DO UPDATE SET identity_key=EXCLUDED.identity_key RETURNING id`,[id('SUB'),task.run.projectId,identityKey,molecule])).rows[0];
   await client.query(`INSERT INTO substrate_candidate_observations(task_id,candidate_id,observation) VALUES($1,$2,$3) ON CONFLICT(task_id,candidate_id) DO UPDATE SET observation=EXCLUDED.observation,updated_at=NOW()`,[task.id,row.id,observation]);
  }
  await client.query(`UPDATE substrate_exploration_tasks SET state=$2,round=round+$3,attempts=0,checkpoint=$4,result=$5,error=NULL,lease_token=NULL,lease_until=NULL,updated_at=NOW() WHERE id=$1`,[task.id,repair?'queued':result.coverage.status==='covered'?'completed':'insufficient',repair?1:0,checkpoint,result]);
  await refreshRun(client,task.run_id);
 });
}
export async function failSubstrateTask(task,error,{release=false}={}){
 await withTransaction(async client=>{
  const r=await client.query(`UPDATE substrate_exploration_tasks SET state=$3,error=$4,
   checkpoint=CASE WHEN $5 THEN jsonb_build_object('history',COALESCE(checkpoint->'history','[]'::jsonb),'extensionEnd',checkpoint->'extensionEnd') ELSE checkpoint END,
   lease_token=NULL,lease_until=NULL,updated_at=NOW() WHERE id=$1 AND lease_token=$2 RETURNING id`,[task.id,task.lease_token,release?'queued':'failed',release?null:String(error?.message||'任务失败').slice(0,500),error?.code==='PAPER_SOURCE_CHANGED']);
  if(r.rowCount)await refreshRun(client,task.run_id);
 });
}
