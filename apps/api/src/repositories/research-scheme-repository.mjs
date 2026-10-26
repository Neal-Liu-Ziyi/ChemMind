import crypto from 'node:crypto';
import {query,withTransaction} from './database.mjs';
import {assertChatProject} from './research-chat-repository.mjs';
import {getSubstrateExploration} from './substrate-exploration-repository.mjs';
import {schemeTargetKey,selectSchemeCandidates,clip} from '../services/research-scheme-policy.mjs';
import {markSubstrateEvidenceAvailability} from '../services/substrate-evidence-service.mjs';
import {markSchemeFeedbackAvailability,verifySchemeFeedbackInput} from './scheme-feedback-repository.mjs';
import {schemePresentation} from '../services/scheme-generation-context.mjs';
import {partitionSchemeRecommendationRecords,recommendationRecordKind,isResearchBranch} from '../services/recommendation-record-context.mjs';

async function restoreOriginSessions(projectId,candidates=[]){
 const ids=[...new Set(candidates.flatMap(c=>(c.origins||[]).filter(o=>!o.sessionId).map(o=>o.jobId)).filter(Boolean))];
 if(!ids.length)return candidates;
 const rows=(await query("SELECT id,session_id,sequence,result->'reactionCandidates' AS cards FROM research_chat_jobs WHERE project_id=$1 AND id=ANY($2)",[projectId,ids])).rows;
 return candidates.map(c=>{
  const titles=[...new Set((c.origins||[]).flatMap(o=>rows.find(r=>r.id===o.jobId)?.cards?.filter(card=>card.id===o.candidateId).map(card=>card.title)||[]).filter(Boolean))];
  const kind=recommendationRecordKind({...c,title:c.title||c.name,product:c.products?.[0]},(c.origins||[]).map(o=>o.message).join(' '));
  return {...c,...(!c.title&&isResearchBranch({recordKind:kind})&&titles.length===1?{title:titles[0]}:{}),origins:(c.origins||[]).map(o=>{const job=rows.find(r=>r.id===o.jobId);return job?{...o,sessionId:job.session_id,sequence:Number(job.sequence)}:o;})};
 });
}

const view=r=>r?{id:r.id,projectId:r.project_id,explorationId:r.exploration_id,originJobId:r.origin_job_id,version:r.version,parentId:r.parent_id,targetKey:r.target_key,request:r.request,status:r.status,stage:r.stage,result:schemePresentation(r.result||{},r.request),error:r.error,budget:{calls:r.used_calls,tokens:r.used_tokens,maxCalls:r.max_calls,maxTokens:r.max_tokens},createdAt:r.created_at,updatedAt:r.updated_at}:null;
const lost=()=>Object.assign(new Error('方案已暂停、范围已更新或执行租约已失效。'),{code:'SCHEME_LEASE_LOST'});
async function lockProject(client,projectId){
 await client.query("SELECT pg_advisory_xact_lock(hashtextextended('auto-r:recycle-bin',0))");
 await assertChatProject(projectId,client,true);
 await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[`schemes:${projectId}`]);
 const active=await client.query("SELECT p.id FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND g.status='active'",[projectId]);
 if(!active.rowCount)throw new Error('研究计划已停用。');
}
export async function latestResearchScheme(projectId){const row=view((await query('SELECT * FROM research_schemes WHERE project_id=$1 ORDER BY version DESC LIMIT 1',[projectId])).rows[0]);if(row)await markSchemeFeedbackAvailability(projectId,row.result);return row;}
export async function researchSchemeOutput(projectId){
 await assertChatProject(projectId);
 const row=(await query(`SELECT s.id,s.version,s.status,s.exploration_id,s.result,s.request,e.status AS exploration_status
  FROM research_schemes s LEFT JOIN substrate_explorations e ON e.id=s.exploration_id AND e.project_id=s.project_id
  WHERE s.project_id=$1 ORDER BY s.version DESC LIMIT 1`,[projectId])).rows[0];
 return row?{id:row.id,version:row.version,status:row.status,summary:schemePresentation(row.result||{},row.request).summary||'',scopeCurrent:row.exploration_id===null||!!row.exploration_status&&row.exploration_status!=='superseded'}:null;
}
export async function getResearchScheme(projectId,id){
 await assertChatProject(projectId);
 const row=(await query('SELECT * FROM research_schemes WHERE project_id=$1 AND id=$2',[projectId,id])).rows[0];
 if(!row)throw new Error('当前项目中没有此研究方案。');
 const run=view(row);
 if(run.request.selectionMode==='all-selected'){
  const candidates=await restoreOriginSessions(projectId,run.result.allCandidates||run.result.candidates||[]);
  run.result=schemePresentation(await partitionSchemeRecommendationRecords({...run.result,candidates,allCandidates:candidates}),run.request);
 }
 const evidenceItems=[...(run.result.hypotheses||[]),...(run.result.lessons||[]),...(run.result.products||[]),...(run.result.controls||[]),...(run.result.candidates||[]),...(run.result.allCandidates||[])];
 for(const screen of run.result.screenings||[])for(const p of Object.values(screen.parameters))if(p.evidence)evidenceItems.push({evidence:[p.evidence]});
 await markSubstrateEvidenceAvailability(projectId,evidenceItems);
 const exploration=(await query('SELECT version,status FROM substrate_explorations WHERE id=$1',[run.explorationId])).rows[0];
 run.explorationVersion=exploration?.version;run.scopeCurrent=exploration?.status!=='superseded';
 run.sourceWarnings=evidenceItems.some(item=>item.evidence?.some(e=>e.source.available===false))?['部分原文已更新或移除；相关历史判断和条件需要重新核对。']:[];
 await markSchemeFeedbackAvailability(projectId,run.result);
 if([...(run.result.feedback||[]),...(run.result.sharedLessons||[])].some(f=>f.sourceState?.available===false))run.sourceWarnings.push('部分实验反馈或共享经验已有更新、原件变化或许可撤回；历史内容保留，不能继续作为当前依据。');
 run.history=(await query('SELECT id,version,status,created_at FROM research_schemes WHERE project_id=$1 AND target_key=$2 ORDER BY version DESC LIMIT 12',[projectId,run.targetKey])).rows.map(r=>({id:r.id,version:r.version,status:r.status,createdAt:r.created_at}));
 return run;
}
export async function createResearchScheme(projectId,{explorationId=null,conversationInput=null,originJobId,requestKey,request,parentId=null}){
 return withTransaction(async client=>{
  await lockProject(client,projectId);
  const existing=(await client.query('SELECT * FROM research_schemes WHERE project_id=$1 AND request_key=$2',[projectId,requestKey])).rows[0];if(existing)return view(existing);
  const exploration=(await client.query('SELECT * FROM substrate_explorations WHERE id=$1 AND project_id=$2 FOR SHARE',[explorationId,projectId])).rows[0];
  if(explorationId&&(!exploration||exploration.status==='superseded'))throw new Error('底物范围已有更新，请从当前探索创建方案。');
  if(!(await client.query('SELECT id FROM research_chat_jobs WHERE id=$1 AND project_id=$2 AND NOT cancel_requested',[originJobId,projectId])).rowCount)throw new Error('原始对话不存在或已取消。');
  const latest=(await client.query('SELECT * FROM research_schemes WHERE project_id=$1 ORDER BY version DESC LIMIT 1 FOR UPDATE',[projectId])).rows[0];
  if((latest?.id||null)!==parentId)throw new Error('研究方案已有更新，请刷新后重试。');
  if(!explorationId){
   conversationInput=conversationInput||latest?.conversation_input;
   if(!conversationInput?.contract||!conversationInput.candidates?.length)throw new Error('缺少可用于生成方案的对话底物信息。');
   const ids=conversationInput.sourceJobIds||[];
   const sources=await client.query('SELECT id FROM research_chat_jobs WHERE project_id=$1 AND id=ANY($2::text[])',[projectId,ids]);
   if(!ids.length||sources.rowCount!==ids.length)throw new Error('对话方案来源不属于当前项目。');
   if(request.selectedIds.some(id=>!conversationInput.candidates.some(c=>c.id===id)))throw new Error('所选分子不属于当前对话方案。');
  }
  if(explorationId&&request.selectedIds.length){
   const ids=(await client.query(`SELECT DISTINCT c.id FROM substrate_candidates c JOIN substrate_candidate_observations o ON o.candidate_id=c.id JOIN substrate_exploration_tasks t ON t.id=o.task_id
    WHERE c.project_id=$1 AND t.run_id=$2 AND c.id=ANY($3::text[]) AND o.observation->>'disposition'<>'excluded'`,[projectId,explorationId,request.selectedIds])).rows.map(r=>r.id);
   if(request.selectedIds.some(id=>!ids.includes(id)))throw new Error('所选分子不是当前探索中的可用候选。');
  }
  if(latest)await client.query("UPDATE research_schemes SET status='superseded',lease_token=NULL,lease_until=NULL,updated_at=NOW() WHERE id=$1 AND status IN ('queued','running','paused','awaiting-budget','failed')",[latest.id]);
  const row=(await client.query(`INSERT INTO research_schemes(id,project_id,exploration_id,origin_job_id,request_key,version,parent_id,target_key,request,status,conversation_input,stage)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'queued',$10,$11) RETURNING *`,[`SCHEME-${crypto.randomUUID()}`,projectId,explorationId,originJobId,requestKey,(latest?.version||0)+1,parentId,schemeTargetKey(exploration?.contract||conversationInput.contract),request,explorationId?null:conversationInput,explorationId?'waiting-substrates':'queued'])).rows[0];
  if(request.selectionMode==='all-selected'){
   const calls=Math.max(16,request.selectedIds.length*5+2);
   await client.query('UPDATE research_schemes SET max_calls=$2,max_tokens=$3 WHERE id=$1',[row.id,calls,calls*18000]);
   row.max_calls=calls;row.max_tokens=calls*18000;
  }
  return view(row);
 });
}
export async function controlResearchScheme(projectId,id,{action,expectedVersion}){
 return withTransaction(async client=>{
  await lockProject(client,projectId);
  const row=(await client.query('SELECT * FROM research_schemes WHERE project_id=$1 AND id=$2 FOR UPDATE',[projectId,id])).rows[0];
  if(!row||row.version!==expectedVersion||row.status==='superseded')throw new Error('方案版本已有更新，请刷新。');
  if(action==='pause'){
   if(!['queued','running'].includes(row.status))throw new Error('此方案当前没有运行。');
   await client.query("UPDATE research_schemes SET status='paused',lease_token=NULL,lease_until=NULL,updated_at=NOW() WHERE id=$1",[id]);
  }else if(['resume','retry'].includes(action)){
   if(!['paused','awaiting-budget','failed'].includes(row.status))throw new Error('此方案无需恢复；需要新方案时请创建修订。');
   if((await client.query('SELECT status FROM substrate_explorations WHERE id=$1',[row.exploration_id])).rows[0]?.status==='superseded')throw new Error('底物范围已更新，请基于当前范围重新形成方案。');
   await client.query(`UPDATE research_schemes SET status='queued',error=NULL,attempts=0,lease_token=NULL,lease_until=NULL,
    max_calls=CASE WHEN used_calls>=max_calls THEN max_calls+12 ELSE max_calls END,
    max_tokens=CASE WHEN used_tokens+18000>max_tokens THEN max_tokens+100000 ELSE max_tokens END,updated_at=NOW() WHERE id=$1`,[id]);
  }else throw new Error('未知的方案操作。');
  return {id};
 });
}
export async function claimResearchScheme(){
 return withTransaction(async client=>{
  await client.query(`UPDATE research_schemes s SET status='superseded',lease_token=NULL,lease_until=NULL,error='底物范围已更新，请从最新范围创建方案。'
   FROM substrate_explorations e WHERE s.exploration_id=e.id AND e.status='superseded' AND s.status IN ('queued','running','paused','awaiting-budget','failed')`);
  await client.query("UPDATE research_schemes SET status='failed',error='任务多次中断，请重试以继续已保存的阶段。',lease_token=NULL WHERE status='running' AND lease_until<NOW() AND attempts>=3");
  const row=(await client.query(`SELECT s.* FROM research_schemes s LEFT JOIN substrate_explorations e ON e.id=s.exploration_id JOIN projects p ON p.id=s.project_id JOIN research_programs g ON g.id=p.program_id
   WHERE (s.status='queued' OR s.status='running' AND s.lease_until<NOW()) AND (e.status='completed' OR s.exploration_id IS NULL) AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox'
   AND (jsonb_array_length(COALESCE(s.request->'selectedIds','[]'))>0 OR NOT EXISTS(SELECT 1 FROM recommendation_runs pr WHERE pr.project_id=s.project_id AND pr.origin_kind='exploration' AND pr.origin_id=s.exploration_id AND pr.status IN ('queued','running')))
   ORDER BY s.updated_at FOR UPDATE OF s SKIP LOCKED LIMIT 1`)).rows[0];
  if(!row)return null;
  const claimed=(await client.query("UPDATE research_schemes SET status='running',attempts=attempts+1,lease_token=$2,lease_until=NOW()+INTERVAL '2 minutes',updated_at=NOW() WHERE id=$1 RETURNING *",[row.id,crypto.randomUUID()])).rows[0];
  return {...view(claimed),checkpoint:claimed.checkpoint,input:claimed.input_snapshot,conversationInput:claimed.conversation_input,leaseToken:claimed.lease_token};
 });
}
async function lease(client,task){
 const result=await client.query(`SELECT s.id FROM research_schemes s LEFT JOIN substrate_explorations e ON e.id=s.exploration_id JOIN projects p ON p.id=s.project_id JOIN research_programs g ON g.id=p.program_id
  WHERE s.id=$1 AND s.lease_token=$2 AND s.status='running' AND s.lease_until>NOW() AND (e.status='completed' OR s.exploration_id IS NULL) AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox' FOR UPDATE OF s`,[task.id,task.leaseToken]);
 if(!result.rowCount)throw lost();
}
export async function heartbeatResearchScheme(task){
 const result=await query(`UPDATE research_schemes s SET lease_until=NOW()+INTERVAL '2 minutes' FROM projects p,research_programs g
  WHERE s.id=$1 AND s.lease_token=$2 AND s.status='running' AND s.lease_until>NOW() AND (s.exploration_id IS NULL OR EXISTS(SELECT 1 FROM substrate_explorations e WHERE e.id=s.exploration_id AND e.status='completed')) AND p.id=s.project_id AND p.status='active' AND g.id=p.program_id AND g.status='active' RETURNING s.id`,[task.id,task.leaseToken]);return !!result.rowCount;
}
export async function loadSchemeInput(task){
 if(task.input)return task.request.selectionMode==='all-selected'?{...task.input,candidates:await restoreOriginSessions(task.projectId,task.input.candidates)}:task.input;
 const direct=task.explorationId?null:task.conversationInput||(await query('SELECT conversation_input FROM research_schemes WHERE project_id=$1 AND id=$2',[task.projectId,task.id])).rows[0]?.conversation_input;
 const run=task.explorationId?await getSubstrateExploration(task.projectId,task.explorationId):{...direct,tasks:[],version:null};
 let candidates=task.request.selectionMode==='all-selected'?task.request.selectedIds.map(id=>{const candidate=run.candidates.find(c=>c.id===id);if(!candidate)throw new Error('所选底物记录不完整，请重新选择。');return candidate;}):selectSchemeCandidates(run.candidates,task.request.selectedIds),priority=null;
 if(task.explorationId&&!task.request.selectedIds.length){
  const row=(await query("SELECT id FROM recommendation_runs WHERE project_id=$1 AND origin_kind='exploration' AND origin_id=$2 AND status='completed' ORDER BY created_at DESC LIMIT 1",[task.projectId,task.explorationId])).rows[0];
  if(row){const {getRecommendation}=await import('./recommendation-repository.mjs');const recommendation=await getRecommendation(task.projectId,row.id);
   if(!recommendation.current)throw new Error('推荐依据或采购条件已有变化，请先重新评分，再生成方案。');
   if(recommendation.current){
    const ids=recommendation.result.portfolio.selectedIds;
    if(!ids.length)throw new Error('当前预算／硬性约束下没有可入选候选，请在推荐卡补充费用或调整预算后重新评分。');
    candidates=selectSchemeCandidates(run.candidates,ids).slice(0,12);
    priority={runId:row.id,rule:recommendation.result.version,selectedIds:ids,decisions:recommendation.result.portfolio.decisions};
   }
  }
 }
 const parent=task.parentId?await getResearchScheme(task.projectId,task.parentId):null;
 if(task.request.selectionMode==='all-selected')candidates=await restoreOriginSessions(task.projectId,candidates);
 const same=parent?.targetKey===task.targetKey;
 return {contract:{...run.contract,...(task.request.localOnly?{sourceScope:'project'}:{})},selectionSeed:direct?.selectionSeed,explorationVersion:run.version,candidates,priority,conversationReactions:direct?.conversationReactions||[],
  coverage:run.tasks.map(t=>({category:t.category,state:t.state,result:t.result,error:t.error})),
  previous:same?parent.result.hypotheses||[]:[],lessons:same?parent.result.lessons||[]:[],
  feedback:same?(parent.result.feedback||[]).filter(f=>f.sourceState?.available!==false):[],
  sharedLessons:same?(parent.result.sharedLessons||[]).filter(l=>l.sourceState?.available!==false):[],
  previousDesign:same?{version:parent.version,modelReactions:parent.result.modelReactions||[],products:parent.result.products||[],screenings:parent.result.screenings||[],controls:parent.result.controls||[]}:null,
  allCandidates:run.candidates.map(({fingerprint,...c})=>c)};
}
export async function saveSchemeProgress(task,{checkpoint,stage,result,input}){
 return withTransaction(async client=>{await lease(client,task);await client.query(`UPDATE research_schemes SET checkpoint=$2,stage=$3,result=COALESCE($4::jsonb,result),input_snapshot=COALESCE(input_snapshot,$5::jsonb),updated_at=NOW() WHERE id=$1`,[task.id,checkpoint,stage,result||null,input||null]);});
}
export async function reserveSchemeCall(task,checkpoint,stage){
 return withTransaction(async client=>{
  await lease(client,task);
  const row=(await client.query('SELECT * FROM research_schemes WHERE id=$1',[task.id])).rows[0];
  if(row.used_calls>=row.max_calls||row.used_tokens+18000>row.max_tokens){
   await client.query("UPDATE research_schemes SET status='awaiting-budget',lease_token=NULL,lease_until=NULL,updated_at=NOW() WHERE id=$1",[task.id]);return false;
  }
  await client.query('UPDATE research_schemes SET used_calls=used_calls+1,used_tokens=used_tokens+18000,checkpoint=$2,stage=$3,updated_at=NOW() WHERE id=$1',[task.id,checkpoint,stage]);return true;
 });
}
export async function finishSchemeCall(task,checkpoint,tokens){
 return withTransaction(async client=>{await lease(client,task);await client.query('UPDATE research_schemes SET checkpoint=$2,used_tokens=GREATEST(0,used_tokens-18000+$3),updated_at=NOW() WHERE id=$1',[task.id,checkpoint,Math.max(0,Math.ceil(tokens||18000))]);});
}
export async function completeResearchScheme(task,result,checkpoint){
 await verifySchemeFeedbackInput(task.projectId,result);
 return withTransaction(async client=>{await lease(client,task);await client.query("UPDATE research_schemes SET result=$2,checkpoint=$3,status='completed',stage='complete',error=NULL,lease_token=NULL,lease_until=NULL,updated_at=NOW() WHERE id=$1",[task.id,result,checkpoint]);});
}
export async function failResearchScheme(task,error,{release=false}={}){
 const changed=error.code==='PAPER_SOURCE_CHANGED';
 await query(`UPDATE research_schemes SET status=$3,error=$4,checkpoint=CASE WHEN $5 THEN '{}'::jsonb ELSE checkpoint END,
  input_snapshot=CASE WHEN $5 THEN NULL ELSE input_snapshot END,lease_token=NULL,lease_until=NULL,updated_at=NOW() WHERE id=$1 AND lease_token=$2`,[task.id,task.leaseToken,release?'queued':'failed',release?null:clip(error.message,500),changed]);
}

// Compact, same-target, same-project lessons inform the next category's queries.
// Historical quotes are rechecked before reuse and never masquerade as new facts.
export async function relevantSchemeLessons(projectId,contract,categoryId){
 const row=(await query("SELECT result,id,version FROM research_schemes WHERE project_id=$1 AND target_key=$2 AND status='completed' ORDER BY version DESC LIMIT 1",[projectId,schemeTargetKey(contract)])).rows[0];
 if(!row)return [];
 await markSchemeFeedbackAvailability(projectId,row.result);
 const lessons=[...(row.result.lessons||[]).filter(l=>l.categoryIds.includes(categoryId)),...(row.result.sharedLessons||[])].filter(l=>l.sourceState?.available!==false).sort((a,b)=>Number(!!b.feedbackSource)-Number(!!a.feedbackSource)).slice(0,4);
 await markSubstrateEvidenceAvailability(projectId,lessons);
 return lessons.map(l=>({...l,evidence:l.evidence.filter(e=>e.source.available!==false),fact:l.evidence.some(e=>e.source.available===false)?'':l.fact,
  sourceSchemeId:row.id,sourceVersion:row.version,authority:'Bounded provisional interpretation; use to choose next queries, never to exclude a whole class or claim experimental failure.'}));
}
