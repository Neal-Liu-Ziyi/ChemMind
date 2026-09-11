import crypto from 'node:crypto';
import {query,withTransaction} from './database.mjs';
import {getResearchProgress} from './research-progress-repository.mjs';
import {currentResearchActionInput} from '../services/research-action-policy.mjs';
import {queuePreparedResearchAction} from './research-action-repository.mjs';
import {enqueueChatJobWithClient} from './research-chat-repository.mjs';
import {validateCycleLimits,researchCycleControlHash,cycleHash,cycleJobUsage,cyclePrompt} from '../services/research-cycle-policy.mjs';
import {appendActivity} from './research-activity-repository.mjs';
const event=(client,id,kind,detail={})=>client.query('INSERT INTO research_cycle_events(cycle_id,kind,detail) VALUES($1,$2,$3)',[id,kind,detail]);
async function lockProject(client,projectId){
 await client.query("SELECT pg_advisory_xact_lock(hashtextextended('auto-r:recycle-bin',0))");
 await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`research-progress:${projectId}`]);
 const p=(await client.query('SELECT p.status,p.mode,g.status AS program_status FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 FOR UPDATE OF p FOR SHARE OF g',[projectId])).rows[0];if(!p)throw new Error('Project not found');return p;
}
async function rounds(client,id){return (await client.query('SELECT r.*,j.state AS job_state,j.result,j.budget,j.attempts,j.cancel_requested FROM research_cycle_rounds r JOIN research_chat_jobs j ON j.id=r.job_id WHERE cycle_id=$1 ORDER BY ordinal',[id])).rows;}
const totals=rs=>({tokens:rs.reduce((n,r)=>n+(r.charged_tokens||0),0),calls:rs.reduce((n,r)=>n+(r.charged_calls||0),0)});
async function enqueueRound(client,cycle,progress,rs){
 const used=totals(rs),remaining=cycle.limits.totalTokens-used.tokens,calls=cycle.limits.modelCalls-used.calls;
 if(rs.length>=cycle.limits.maxRounds||remaining<4000||calls<1){await closeCycle(client,cycle,'completed',rs.length>=cycle.limits.maxRounds?'round-limit':'allowance-limit');return;}
 const ordinal=rs.length+1,input={message:cyclePrompt(progress,ordinal),attachmentIds:[],language:'zh',onlineAllowed:false,sessionId:cycle.session_id,purpose:'question',requestKey:`${cycle.id}:${ordinal}`};input.requestHash=cycleHash(input);
 const budget={perCallTokens:Math.min(32000,remaining),totalTokens:remaining,modelCalls:Math.min(4,calls),accounting:'uncached-input-output-v1',cycleId:cycle.id};
 const job=await enqueueChatJobWithClient(client,cycle.project_id,input,budget);
 await client.query('INSERT INTO research_cycle_rounds(cycle_id,ordinal,job_id) VALUES($1,$2,$3)',[cycle.id,ordinal,job.id]);await event(client,cycle.id,'planning-queued',{ordinal,jobId:job.id,budget});
}
async function closeCycle(client,cycle,state,reason){await client.query('UPDATE research_cycles SET state=$2,reason=$3,updated_at=NOW() WHERE id=$1',[cycle.id,state,reason]);await event(client,cycle.id,state,{reason});}
async function stopChildren(client,cycle){
 const jobs=(await client.query("UPDATE research_chat_jobs j SET cancel_requested=TRUE,state=CASE WHEN state='running' THEN state ELSE 'cancelled' END,updated_at=NOW() FROM research_cycle_rounds r WHERE r.cycle_id=$1 AND r.job_id=j.id AND j.state IN ('queued','running','awaiting-budget') RETURNING j.id,j.activity_attempt,j.state",[cycle.id])).rows;
 for(const j of jobs)await appendActivity(client,j.id,j.activity_attempt,j.state==='running'?'stop-requested':'cancelled',j.state,{reasonCode:'research-cycle-stopped'});
 const actions=(await client.query("UPDATE research_action_runs a SET state='cancelled',lease_token=NULL,lease_until=NULL,updated_at=NOW() WHERE a.project_id=$2 AND a.state IN ('queued','running') AND (a.id IN(SELECT action_id FROM research_cycle_rounds WHERE cycle_id=$1) OR a.input->'decision'->'modelDecision'->>'id' IN(SELECT j.result->'researchDecision'->>'id' FROM research_cycle_rounds r JOIN research_chat_jobs j ON j.id=r.job_id WHERE r.cycle_id=$1)) RETURNING a.id",[cycle.id,cycle.project_id])).rows;
 for(const a of actions)await client.query("INSERT INTO research_action_events(action_id,state,detail) VALUES($1,'cancelled','{\"reason\":\"research-cycle-stopped\"}')",[a.id]);
}
export async function listResearchCycles(projectId){
 const p=(await query('SELECT id FROM projects WHERE id=$1',[projectId])).rows[0];if(!p)throw new Error('Project not found');
 const cycles=(await query('SELECT * FROM research_cycles WHERE project_id=$1 ORDER BY created_at DESC LIMIT 10',[projectId])).rows;
 for(const cycle of cycles){const rs=await rounds({query},cycle.id);cycle.usage=totals(rs);cycle.rounds=rs.map(({result,budget,...r})=>r);cycle.events=(await query('SELECT kind,detail,created_at FROM research_cycle_events WHERE cycle_id=$1 ORDER BY id',[cycle.id])).rows;}
 return {cycles};
}
export async function startResearchCycle(projectId,payload){
 if(!/^[A-Za-z0-9_-]{8,100}$/.test(payload?.requestId||'')||!Number.isInteger(payload.expectedVersion)||typeof payload.contextHash!=='string')throw new Error('Invalid research cycle request');
 const limits=validateCycleLimits(payload.limits),requestHash=cycleHash(payload);
 await withTransaction(async client=>{
  const p=await lockProject(client,projectId);if(p.status!=='active'||p.program_status!=='active'||p.mode==='public-sandbox')throw new Error('Select an active research project');
  const prior=(await client.query('SELECT request_hash FROM research_cycles WHERE project_id=$1 AND request_id=$2',[projectId,payload.requestId])).rows[0];if(prior){if(prior.request_hash!==requestHash)throw new Error('Cycle retry changed its inputs');return;}
  if((await client.query("SELECT id FROM research_cycles WHERE project_id=$1 AND state IN ('active','stopping')",[projectId])).rowCount)throw new Error('当前项目已有连续推进任务。');
  const progress=await getResearchProgress(projectId);if(progress.version!==payload.expectedVersion||progress.context.contextHash!==payload.contextHash||progress.automation.pending)throw new Error('研究进展已变化，请刷新后再开始。');
  if(progress.requiresReview)throw new Error('当前计划需要重新核对，请先保存当前计划。');
  if(['stopped','blocked'].includes(progress.state.status)||!progress.state.questions.some(q=>q.status==='open'))throw new Error('当前计划没有可推进的开放问题，或已停止／阻塞。');
  if((await client.query("SELECT id FROM research_chat_jobs WHERE project_id=$1 AND state IN ('queued','running','awaiting-budget')",[projectId])).rowCount)throw new Error('请先等待当前聊天任务结束。');
  const id=`RCYCLE-${crypto.randomUUID()}`,sessionId=payload.sessionId||(await client.query('SELECT id FROM research_chat_sessions WHERE project_id=$1 ORDER BY created_at DESC LIMIT 1',[projectId])).rows[0]?.id||`RCS-${projectId}`;
  if(payload.sessionId&&!(await client.query('SELECT id FROM research_chat_sessions WHERE project_id=$1 AND id=$2',[projectId,sessionId])).rowCount)throw new Error('Conversation not found in this project');
  await client.query('INSERT INTO research_chat_sessions(id,project_id) VALUES($1,$2) ON CONFLICT(id) DO NOTHING',[sessionId,projectId]);
  const cycle=(await client.query("INSERT INTO research_cycles(id,project_id,session_id,request_id,request_hash,state,control_hash,limits,deadline) VALUES($1,$2,$3,$4,$5,'active',$6,$7,NOW()+$8*INTERVAL '1 minute') RETURNING *",[id,projectId,sessionId,payload.requestId,requestHash,researchCycleControlHash(progress),limits,limits.maxMinutes])).rows[0];
  await event(client,id,'started',{limits,sourceScope:'existing-project-only'});await enqueueRound(client,cycle,progress,[]);
 });return listResearchCycles(projectId);
}
export async function stopResearchCycle(projectId,id){
 await withTransaction(async client=>{await lockProject(client,projectId);const cycle=(await client.query("SELECT * FROM research_cycles WHERE project_id=$1 AND id=$2 AND state IN ('active','stopping') FOR UPDATE",[projectId,id])).rows[0];if(!cycle)return;await stopChildren(client,cycle);if(cycle.state!=='stopping')await closeCycle(client,cycle,'stopping','user-stopped');});return listResearchCycles(projectId);
}
export async function tickResearchCycle(id){return withTransaction(async client=>{
 const found=(await client.query("SELECT project_id FROM research_cycles WHERE id=$1 AND state IN ('active','stopping')",[id])).rows[0];if(!found)return false;
 const p=await lockProject(client,found.project_id),cycle=(await client.query("SELECT * FROM research_cycles WHERE id=$1 AND state IN ('active','stopping') FOR UPDATE",[id])).rows[0];if(!cycle)return false;
 await client.query('UPDATE research_cycles SET updated_at=NOW() WHERE id=$1',[id]);
 let rs=await rounds(client,id),latest=rs.at(-1);
 if(cycle.state==='active'&&(p.status!=='active'||p.program_status!=='active'||new Date(cycle.deadline)<=new Date())){await stopChildren(client,cycle);await closeCycle(client,cycle,'stopping',p.status!=='active'||p.program_status!=='active'?'project-inactive':'time-limit');return true;}
 if(cycle.state==='stopping'){
  if(rs.some(r=>r.job_state==='running'))return true;
  for(const r of rs.filter(r=>r.charged_tokens===null)){const u=cycleJobUsage({...r,state:r.job_state});await client.query('UPDATE research_cycle_rounds SET charged_tokens=$3,charged_calls=$4,accounting_basis=$5 WHERE cycle_id=$1 AND ordinal=$2',[id,r.ordinal,u.tokens,u.calls,u.basis]);}
  await closeCycle(client,cycle,'stopped',cycle.reason);return true;
 }
 const progress=await getResearchProgress(cycle.project_id);
 if(researchCycleControlHash(progress)!==cycle.control_hash){await stopChildren(client,cycle);await closeCycle(client,cycle,'stopping','research-context-changed');return true;}
 const interference=(await client.query('SELECT id FROM research_chat_jobs j WHERE project_id=$1 AND created_at>$2 AND NOT EXISTS(SELECT 1 FROM research_cycle_rounds r WHERE r.job_id=j.id) LIMIT 1',[cycle.project_id,cycle.created_at])).rowCount;
 if(interference){await stopChildren(client,cycle);await closeCycle(client,cycle,'stopping','new-user-message');return true;}
 if(!latest){await enqueueRound(client,cycle,progress,rs);return true;}
 if(['queued','running'].includes(latest.job_state))return true;
 if(latest.charged_tokens===null){const u=cycleJobUsage({...latest,state:latest.job_state});await client.query('UPDATE research_cycle_rounds SET charged_tokens=$3,charged_calls=$4,accounting_basis=$5 WHERE cycle_id=$1 AND ordinal=$2',[id,latest.ordinal,u.tokens,u.calls,u.basis]);latest={...latest,charged_tokens:u.tokens,charged_calls:u.calls};rs[rs.length-1]=latest;await event(client,id,'planning-finished',{ordinal:latest.ordinal,state:latest.job_state,usage:u});}
 if(latest.job_state!=='completed'){await stopChildren(client,cycle);await closeCycle(client,cycle,'failed',latest.job_state==='awaiting-budget'?'allowance-limit':'planning-failed');return true;}
 if(progress.automation.pending)return true;
 if(latest.action_id){
  const action=(await client.query('SELECT state FROM research_action_runs WHERE id=$1',[latest.action_id])).rows[0];if(['queued','running'].includes(action?.state))return true;
  if(action?.state!=='completed'){await closeCycle(client,cycle,'failed','action-failed-or-stale');return true;}
  if(!latest.action_done){await client.query('UPDATE research_cycle_rounds SET action_done=TRUE WHERE cycle_id=$1 AND ordinal=$2',[id,latest.ordinal]);await event(client,id,'action-finished',{actionId:latest.action_id});}
  await enqueueRound(client,cycle,progress,rs);return true;
 }
 const decision=progress.context.researchDecision;
 if(decision?.jobId!==latest.job_id){await closeCycle(client,cycle,'completed','no-current-action-decision');return true;}
 const already=(await client.query("SELECT id,state,kind FROM research_action_runs WHERE project_id=$1 AND input->'decision'->'modelDecision'->>'id'=$2 ORDER BY created_at LIMIT 1",[cycle.project_id,decision.decision.id])).rows[0];
 if(already){
  if(rs.some(r=>r.action_id===already.id)){await closeCycle(client,cycle,'completed','no-new-work');return true;}
  await client.query('UPDATE research_cycle_rounds SET action_id=$3,decision_id=$4 WHERE cycle_id=$1 AND ordinal=$2',[id,latest.ordinal,already.id,decision.decision.id]);await event(client,id,'action-reused',{actionId:already.id,kind:already.kind});return true;
 }
 const prepared=currentResearchActionInput(progress);
 if(!prepared){await closeCycle(client,cycle,'completed',`waiting:${progress.automation.proposal?.nextAction?.kind||'input'}`);return true;}
 const existing=(await client.query('SELECT id,state FROM research_action_runs WHERE project_id=$1 AND input_hash=$2',[cycle.project_id,prepared.inputHash])).rows[0];
 if(existing?.state==='completed'||rs.some(r=>r.decision_id===decision.decision.id)){await closeCycle(client,cycle,'completed','no-new-work');return true;}
 const action=await queuePreparedResearchAction(client,cycle.project_id,progress,prepared,true);
 if(!action){await closeCycle(client,cycle,'completed','research-context-changed');return true;}
 await client.query('UPDATE research_cycle_rounds SET action_id=$3,decision_id=$4 WHERE cycle_id=$1 AND ordinal=$2',[id,latest.ordinal,action.id,decision.decision.id]);await event(client,id,'action-queued',{actionId:action.id,kind:action.kind,decisionId:decision.decision.id});return true;
});}
export function startResearchCycleLoop(){let stopped=false,busy=false;const tick=async()=>{if(stopped||busy)return;busy=true;try{const cycles=(await query("SELECT id FROM research_cycles WHERE state IN ('active','stopping') ORDER BY updated_at LIMIT 20")).rows;for(const c of cycles){if(stopped)break;await tickResearchCycle(c.id);}}catch(e){console.error('Research cycle deferred:',e.code||e.name);}finally{busy=false;}};const timer=setInterval(tick,3000);timer.unref();void tick();return()=>{stopped=true;clearInterval(timer);};}
