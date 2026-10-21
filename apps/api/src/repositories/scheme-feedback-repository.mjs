import crypto from 'node:crypto';
import {query,withTransaction} from './database.mjs';
import {assertChatProject} from './research-chat-repository.mjs';
import {readExperimentRawFile} from '../services/experiment-raw-files.mjs';
import {getMeasurementResult} from './measurement-result-repository.mjs';
import {bindFeedback,normalizeFeedback,applyFeedback,feedbackLesson,requiredText} from '../services/scheme-feedback-policy.mjs';
import {digest} from '../services/substrate-exploration-policy.mjs';
import {scanForSensitiveData} from '@auto-r/agent';

const uid=prefix=>`${prefix}-${crypto.randomUUID()}`;
const clientDefault={query};
const view=r=>r?{id:r.id,rootId:r.root_id,projectId:r.project_id,revision:r.revision,binding:r.binding,input:r.input,assessment:r.assessment,reason:r.reason,fingerprint:r.fingerprint,createdAt:r.created_at}:null;
function validateRequest(payload){
 if(!payload||JSON.stringify(payload).length>40000||!/^[a-zA-Z0-9:_-]{8,150}$/.test(payload.requestKey||'')||payload.researcherConfirmed!==true||!scanForSensitiveData(payload).safe)throw new Error('请核对反馈内容后确认提交，且不要包含 API 凭据。');
 requiredText(payload.reason,'本次记录或修订原因',1200);
}
async function lock(client,projectId){
 await client.query("SELECT pg_advisory_xact_lock(hashtextextended('auto-r:recycle-bin',0))");
 await assertChatProject(projectId,client,true);
 await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`schemes:${projectId}`]);
 if(!(await client.query("SELECT p.id FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND g.status='active'",[projectId])).rowCount)throw new Error('研究计划已停用。');
}
async function currentScheme(client,projectId,id,version){
 const r=(await client.query('SELECT * FROM research_schemes WHERE project_id=$1 ORDER BY version DESC LIMIT 1 FOR UPDATE',[projectId])).rows[0];
 if(!r||r.id!==id||r.version!==version||r.status!=='completed')throw new Error('方案已有更新或尚未完成，请刷新后核对反馈归属。');
 if((await client.query('SELECT status FROM substrate_explorations WHERE id=$1',[r.exploration_id])).rows[0]?.status==='superseded')throw new Error('底物范围已改变，请从当前范围的方案登记反馈。');
 return r;
}
async function derive(client,row,result,requestKey){
 return (await client.query(`INSERT INTO research_schemes(id,project_id,exploration_id,origin_job_id,request_key,version,parent_id,target_key,request,status,stage,result,conversation_input)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'completed','feedback-complete',$10,$11) RETURNING id,version`,
 [uid('SCHEME'),row.project_id,row.exploration_id,row.origin_job_id,requestKey,row.version+1,row.id,row.target_key,row.request,result,row.conversation_input])).rows[0];
}
async function originalFilesCurrent(projectId,files){
 for(const f of files||[]){try{if((await readExperimentRawFile(projectId,f.fileId)).sha256!==f.sha256)return false;}catch(e){if(e.code&&!['ENOENT','EACCES','ENOTDIR'].includes(e.code))throw e;return false;}}
 return true;
}
async function sourceState(entry,client=clientDefault){
 const latest=(await client.query('SELECT id FROM research_scheme_feedback WHERE project_id=$1 AND root_id=$2 ORDER BY revision DESC LIMIT 1',[entry.projectId,entry.rootId])).rows[0];
 if(latest?.id!==entry.id)return {available:false,reason:'反馈已有修订，旧结论需重新核对。'};
 const active=(await client.query("SELECT p.id FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND p.status='active' AND g.status='active'",[entry.projectId])).rowCount;
 if(!active)return {available:false,reason:'反馈来源项目或研究计划已停用。'};
 if(entry.input.source){
  const s=entry.input.source;
  const result=(await client.query('SELECT r.id FROM experiment_result_revisions r JOIN experiment_result_records b ON b.id=r.result_id WHERE r.project_id=$1 AND b.experiment_id=$2 ORDER BY r.version DESC LIMIT 1',[entry.projectId,s.experimentId])).rows[0];
  if(result?.id!==s.revisionId)return {available:false,reason:'关联的正式测量已有新版，请重新绑定。'};
  // Also catch withdrawals or changed approved conditions/hypotheses.
  let c;try{c=await getMeasurementResult(entry.projectId,s.experimentId);}catch{return {available:false,reason:'正式测量的实验身份已不可用。'};}
  if(c.contextHash!==s.contextHash||c.sourceContextHash!==s.sourceContextHash||c.experiment.status==='withdrawn')return {available:false,reason:'正式测量的实验、假设或来源已更新，请重新核对。'};
 }
 if(!await originalFilesCurrent(entry.projectId,entry.input.files))return {available:false,reason:'原始测量文件已变化或不可用。'};
 return {available:true,reason:entry.input.source?'正式测量版本及原件当前可用。':'研究人员确认的观察记录，未独立验证。'};
}
async function shareState(lesson,targetProjectId,client=clientDefault){
 const share=(await client.query('SELECT * FROM research_scheme_feedback_shares WHERE feedback_id=$1 AND target_project_id=$2 ORDER BY sequence DESC LIMIT 1',[lesson.feedbackSource.id,targetProjectId])).rows[0];
 if(!share||share.action!=='allow'||share.id!==lesson.shareId)return {available:false,reason:'共享许可已撤回或更新，请重新审阅。'};
 const row=(await client.query('SELECT * FROM research_scheme_feedback WHERE id=$1',[lesson.feedbackSource.id])).rows[0];
 if(!row||row.fingerprint!==lesson.feedbackSource.fingerprint)return {available:false,reason:'共享经验来源已变化。'};
 if(!(await client.query(`SELECT target.id FROM projects target JOIN projects origin ON origin.id=$2
 WHERE target.id=$1 AND target.program_id=origin.program_id AND target.status='active' AND target.mode<>'public-sandbox'`,[targetProjectId,row.project_id])).rowCount)return {available:false,reason:'目标项目或研究计划归属已变化，请重新核对共享范围。'};
 return sourceState(view(row),client);
}
export async function verifySchemeLessonSources(projectId,lessons){
 for(const l of lessons){
  if(!l.feedbackSource)continue;
  let state;
  if(l.shareId)state=await shareState(l,projectId);
  else{
   const row=(await query('SELECT * FROM research_scheme_feedback WHERE id=$1 AND project_id=$2',[l.feedbackSource.id,projectId])).rows[0];
   state=row&&row.fingerprint===l.feedbackSource.fingerprint?await sourceState(view(row)):{available:false};
  }
  if(!state.available)throw Object.assign(new Error('所用经验的反馈版本或共享许可已变化，请重新读取后继续。'),{code:'PAPER_SOURCE_CHANGED'});
 }
}
export async function markSchemeFeedbackAvailability(projectId,result){
 const states=new Map();
 for(const f of result.feedback||[]){
  const row=(await query('SELECT * FROM research_scheme_feedback WHERE project_id=$1 AND id=$2',[projectId,f.id])).rows[0];
  f.sourceState=row?await sourceState(view(row)):{available:false,reason:'反馈来源不存在。'};states.set(f.id,f.sourceState);
 }
 for(const l of result.lessons||[])if(l.feedbackSource)l.sourceState=states.get(l.feedbackSource.id)||{available:false,reason:'当前方案未保留此反馈绑定。'};
 for(const l of result.sharedLessons||[])l.sourceState=await shareState(l,projectId);
 for(const key of ['candidates','allCandidates','hypotheses','screenings','controls','products'])for(const item of result[key]||[])if(item.feedbackAssessment)item.feedbackAssessment.sourceCurrent=item.feedbackAssessment.sources.every(s=>states.get(s.id)?.available===true);
 return result;
}
export async function verifySchemeFeedbackInput(projectId,input){
 const result={feedback:input.feedback||[],lessons:[],sharedLessons:input.sharedLessons||[]};
 await markSchemeFeedbackAvailability(projectId,result);
 if([...result.feedback,...result.sharedLessons].some(f=>f.sourceState.available===false))throw Object.assign(new Error('实验反馈或共享许可已变化，请重试以读取最新依据。'),{code:'PAPER_SOURCE_CHANGED'});
}
export async function saveSchemeFeedback(projectId,schemeId,payload){
 validateRequest(payload);
 return withTransaction(async client=>{
  await lock(client,projectId);
  const requestHash=digest({schemeId,payload});
  const replay=(await client.query('SELECT * FROM research_scheme_feedback WHERE project_id=$1 AND request_key=$2',[projectId,payload.requestKey])).rows[0];
  if(replay){if(replay.request_hash!==requestHash)throw new Error('同一反馈提交不能改变内容。');const s=(await client.query('SELECT id,version FROM research_schemes WHERE project_id=$1 AND request_key=$2',[projectId,`feedback:${replay.id}`])).rows[0];return {...s,feedback:view(replay)};}
  const row=await currentScheme(client,projectId,schemeId,payload.expectedVersion);
  let previous=null,binding;
  if(payload.rootId){
   previous=(await client.query('SELECT * FROM research_scheme_feedback WHERE project_id=$1 AND root_id=$2 ORDER BY revision DESC LIMIT 1',[projectId,payload.rootId])).rows[0];
   if(!previous||previous.revision!==payload.expectedFeedbackRevision||!row.result.feedback?.some(f=>f.rootId===previous.root_id))throw new Error('反馈已更新或不属于此方案，请刷新。');
   binding=previous.binding;
   if(binding.rowId!==payload.rowId)throw new Error('纠正结果不能改绑到另一组实验。');
  }else binding=bindFeedback({id:row.id,version:row.version,targetKey:row.target_key,result:row.result},payload.rowId);
  let input=payload.input,files=[],source=null;
  if(payload.source){
   const s=payload.source,c=await getMeasurementResult(projectId,s.experimentId),revision=c.revisions[0];
   if(!revision||revision.id!==s.revisionId||c.experiment.status==='withdrawn')throw new Error('正式测量已有变化，请重新选择当前版本。');
   const m=revision.input.metrics.find(m=>m.name===s.metricName),definition=c.experiment.protocol.metrics.find(m=>m.name===s.metricName);
   if(!m||!definition)throw new Error('正式测量中没有该指标。');
   if(!['conversion','analytical-yield','isolated-yield','other'].includes(definition.basis))throw new Error('该测量口径请通过原结果流程分析。');
   // A draft can differ from an approved experiment: carry the approved
   // conditions as the actual conditions instead of claiming draft equality.
   input={...payload.input,sampleId:revision.input.sampleId,observedAt:revision.input.observedAt,summary:revision.input.summary,
    conditionsMode:revision.input.conditionsMode==='unknown'?'unknown':'deviations',actualConditions:revision.input.actualConditions||JSON.stringify(c.experiment.protocol.designRun),metric:{...m,basis:definition.basis}};
   files=revision.input.files;source={experimentId:s.experimentId,revisionId:revision.id,metricName:m.name,contextHash:c.contextHash,sourceContextHash:c.sourceContextHash};
  }
  const normalized=normalizeFeedback(input,binding);
  if(!await originalFilesCurrent(projectId,files))throw new Error('正式测量原始文件不可用，不能作为当前反馈。');
  normalized.input.files=files;normalized.input.source=source;
  const id=uid('SFB'),rootId=previous?.root_id||id,revision=(previous?.revision||0)+1;
  const entry={id,rootId,projectId,revision,binding,...normalized,reason:payload.reason.trim()};entry.fingerprint=digest(entry);
  await client.query(`INSERT INTO research_scheme_feedback(id,project_id,root_id,revision,scheme_id,binding,input,assessment,reason,fingerprint,request_key,request_hash)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,[id,projectId,rootId,revision,binding.schemeId,binding,entry.input,entry.assessment,entry.reason,entry.fingerprint,payload.requestKey,requestHash]);
  const derived=await derive(client,row,applyFeedback(row.result,entry),`feedback:${id}`);
  return {...derived,feedback:entry};
 });
}
export async function schemeFeedbackHistory(projectId,rootId){
 await assertChatProject(projectId);
 return (await query('SELECT * FROM research_scheme_feedback WHERE project_id=$1 AND root_id=$2 ORDER BY revision DESC LIMIT 50',[projectId,rootId])).rows.map(view);
}
export async function feedbackSharingTargets(projectId){
 await assertChatProject(projectId);
 // Existing installation uses shared-account access. Sharing is an explicit
 // project-to-project grant inside a program, not a new per-user ACL.
 return (await query(`SELECT p.id,p.name FROM projects p JOIN projects origin ON origin.id=$1 JOIN research_programs g ON g.id=p.program_id
 WHERE p.program_id=origin.program_id AND p.id<>origin.id AND p.status='active' AND p.mode<>'public-sandbox' AND g.status='active' ORDER BY p.name`,[projectId])).rows;
}
export async function shareSchemeFeedback(projectId,feedbackId,payload){
 validateRequest(payload);
 if(!['allow','revoke'].includes(payload.action))throw new Error('无效的共享操作。');
 return withTransaction(async client=>{
  await lock(client,projectId);
  const requestHash=digest({feedbackId,payload}),old=(await client.query('SELECT * FROM research_scheme_feedback_shares WHERE project_id=$1 AND request_key=$2',[projectId,payload.requestKey])).rows[0];
  if(old){if(old.request_hash!==requestHash)throw new Error('同一共享请求不能改变内容。');return {id:old.id,action:old.action};}
  const f=(await client.query('SELECT * FROM research_scheme_feedback WHERE project_id=$1 AND id=$2',[projectId,feedbackId])).rows[0];
  if(!f)throw new Error('反馈不存在。');
  if(!(await feedbackSharingTargets(projectId)).some(p=>p.id===payload.targetProjectId))throw new Error('请选择同一研究计划下的有效目标项目。');
  if(payload.action==='allow'&&!(await sourceState(view(f),client)).available)throw new Error('只能共享来源当前有效的反馈。');
  const id=uid('SFS');
  await client.query('INSERT INTO research_scheme_feedback_shares(id,project_id,target_project_id,feedback_id,action,reason,request_key,request_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,projectId,payload.targetProjectId,feedbackId,payload.action,payload.reason, payload.requestKey,requestHash]);
  return {id,action:payload.action};
 });
}
export async function availableSharedFeedback(projectId){
 await assertChatProject(projectId);
 const rows=(await query(`SELECT s.*,f.project_id AS origin_project_id,f.binding,f.input,f.assessment,f.root_id,f.revision,f.fingerprint,p.name AS origin_name
 FROM (SELECT DISTINCT ON (feedback_id) * FROM research_scheme_feedback_shares WHERE target_project_id=$1 ORDER BY feedback_id,sequence DESC) s
 JOIN research_scheme_feedback f ON f.id=s.feedback_id JOIN projects p ON p.id=f.project_id JOIN projects target ON target.id=$1
 WHERE s.action='allow' AND target.program_id=p.program_id AND target.status='active' AND target.mode<>'public-sandbox' ORDER BY s.sequence DESC LIMIT 30`,[projectId])).rows;
 const items=[];
 for(const r of rows){const entry={id:r.feedback_id,rootId:r.root_id,projectId:r.origin_project_id,revision:r.revision,binding:r.binding,input:r.input,assessment:r.assessment,fingerprint:r.fingerprint};
  const state=await sourceState(entry);if(!state.available)continue;
  items.push({...feedbackLesson(entry),shareId:r.id,originProjectId:r.origin_project_id,originProjectName:r.origin_name,sourceBinding:r.binding,sourceState:state});
 }
 return items;
}
export async function importSharedFeedback(projectId,schemeId,payload){
 validateRequest(payload);
 const applicability=requiredText(payload.applicability,'对当前体系的适用性判断'),differences=requiredText(payload.differences,'体系差异与不能直接迁移的部分'),exceptions=requiredText(payload.exceptions,'例外和待验证事项');
 return withTransaction(async client=>{
  await lock(client,projectId);
  const requestHash=digest({schemeId,payload}),replay=(await client.query('SELECT id,version,result FROM research_schemes WHERE project_id=$1 AND request_key=$2',[projectId,`share:${payload.requestKey}`])).rows[0];
  if(replay){if(replay.result.sharedFeedbackRequestHash!==requestHash)throw new Error('同一经验引入请求不能修改内容。');return {id:replay.id,version:replay.version};}
  const row=await currentScheme(client,projectId,schemeId,payload.expectedVersion);
  const lesson=(await availableSharedFeedback(projectId)).find(l=>l.shareId===payload.shareId);
  if(!lesson)throw new Error('共享经验已撤回、来源已变化或没有对本项目开放。');
  const result=structuredClone(row.result);
  const imported={...lesson,id:`shared:${lesson.feedbackSource.id}`,targetKey:row.target_key,applicability,differences,exceptions,reviewReason:payload.reason,reviewedAt:new Date().toISOString(),authority:'cross-project analogy; not evidence that the target reaction works'};
  result.sharedLessons=[...(result.sharedLessons||[]).filter(l=>l.feedbackSource.rootId!==lesson.feedbackSource.rootId),imported];
  result.sharedFeedbackRequestHash=requestHash;
  result.summary='已将获准共享的经验作为有边界的类比引入。当前体系的适用性和差异已记录，尚未验证的结论不会直接继承。';
  return derive(client,row,result,`share:${payload.requestKey}`);
 });
}
