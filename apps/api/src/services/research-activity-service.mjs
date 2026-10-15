import {listResearchActivities,getResearchActivity,normalizeActivityDetails} from '../repositories/research-activity-repository.mjs';
import {getProjectLiterature} from './literature-service.mjs';
import {groupChatCitations} from './chat-literature-report.mjs';
import {scanForSensitiveData} from '@auto-r/agent';
import {legacyChatBudgetRequest} from '../repositories/research-chat-repository.mjs';

const iso=value=>value?new Date(value).toISOString():null;
const publicText=value=>scanForSensitiveData({text:value}).safe?String(value||'').slice(0,1000):'Details unavailable';
export function cumulativeExecutionTime(events,row,now=Date.now()) {
  let start=null,total=0;
  for(const event of events){const time=new Date(event.created_at).getTime();if(event.event_type==='started'){if(start!=null)total+=Math.max(0,time-start);start=time;}else if(start!=null&&(['completed','failed','cancelled','requeued'].includes(event.event_type)||event.phase==='awaiting-budget')){total+=Math.max(0,time-start);start=null;}}
  if(start!=null)total+=Math.max(0,(row.state==='running'?now:new Date(row.execution_ended_at||row.updated_at).getTime())-start);
  return total;
}
export function activityStopReason(row) {
  if(row.state==='awaiting-budget'||legacyChatBudgetRequest(row))return 'budget-increase-required';
  if(['running','queued'].includes(row.state))return null;
  if(row.cancel_requested)return 'user-stopped';
  if(row.state==='completed'&&row.result?.stopReason)return row.result.stopReason;
  if(row.state==='cancelled')return 'user-stopped';
  if(row.state==='failed')return /time limit/i.test(row.error_message||'')?'time-limit':/budget/i.test(row.error_message||'')?'budget-limit':'execution-failed';
  if((row.result?.warnings||[]).some(w=>/budget|预算/.test(w)))return 'budget-limit';
  return row.result?.partial?'partial-report':'completed';
}
export function activitySummary(row,now=Date.now()) {
  if(legacyChatBudgetRequest(row))row={...row,state:'awaiting-budget',phase:'awaiting-budget',error_message:null};
  const active=['queued','running'].includes(row.state);
  const start=row.state==='queued'?row.updated_at:row.execution_started_at||row.created_at;
  const end=active?now:new Date(row.execution_ended_at||row.updated_at).getTime();
  const stats=active||row.state==='awaiting-budget'||row.state==='failed'||row.state==='cancelled'?{...row.result?.statistics,...row.progress}:{...row.progress,...row.result?.statistics};
  return {id:row.id,sequence:Number(row.sequence),projectId:row.project_id,sessionId:row.session_id,message:row.message,state:row.state,phase:row.phase,purpose:row.chat_purpose,
    kind:row.result?.kind||(row.progress?.candidates!=null?'research':row.chat_purpose)||'auto',partial:row.result?.partial===true,cancelRequested:row.cancel_requested,
    createdAt:iso(row.created_at),startedAt:iso(row.execution_started_at),endedAt:active?null:iso(row.execution_ended_at||row.updated_at),
    elapsedMs:Math.max(0,end-new Date(start).getTime()),timingEstimated:!row.execution_started_at,
    attempt:row.activity_attempt||0,modelCallCount:Number(row.observed_model_calls||row.result?.legacyModelCalls||row.result?.modelCalls?.length||0),
    statistics:{mode:row.source_mode==='imported'||row.progress?.analysisStage||row.result?.analysisNotebook?'imported':stats.mode,candidates:stats.candidates??null,acquired:stats.acquired??null,pages:stats.pages??null,queries:Array.isArray(stats.queries)?stats.queries.length:stats.queries??null},
    stopReason:activityStopReason(row),error:row.error_message?publicText(row.error_message):null};
}
export async function researchActivityList(projectId,options={}) {
  const result=await listResearchActivities(projectId,options);
  return {activities:result.rows.map(row=>activitySummary(row)),counts:result.counts,legacyRunCount:result.legacyRunCount,nextCursor:result.nextCursor};
}
export async function researchActivityDetail(projectId,jobId) {
  const [{row,events:storedEvents},library]=await Promise.all([getResearchActivity(projectId,jobId),getProjectLiterature(projectId)]);
  const events=storedEvents.map(event=>({...event,details:normalizeActivityDetails(event.details)}));
  const calls=events.filter(e=>e.event_type==='model-started').map(start=>{
    const end=events.find(e=>e.attempt===start.attempt&&e.details.callId===start.details.callId&&['model-completed','model-failed'].includes(e.event_type));
    return {attempt:start.attempt,callId:start.details.callId,schema:start.details.schema,model:end?.details.model||null,status:end?.event_type==='model-completed'?'completed':end?'failed':row.state==='running'&&start.attempt===row.activity_attempt?'running':'interrupted',startedAt:iso(start.created_at),endedAt:iso(end?.created_at),durationMs:end?.details.durationMs??null,inputTokens:end?.details.inputTokens??null,cachedTokens:end?.details.cachedTokens??null,outputTokens:end?.details.outputTokens??null,reasonCode:end?.details.reasonCode||null};
  });
  const legacyCalls=!calls.length?(row.result?.modelCalls||[]).map((c,index)=>({callId:`legacy-${index}`,schema:c.schema||null,model:c.model||c.modelRef||null,status:'recorded',durationMs:c.durationMs??null,inputTokens:c.usage?.input_tokens??null,outputTokens:c.usage?.output_tokens??null,startedAt:null,endedAt:null})):[];
  const citations=groupChatCitations(row.result?.citations||[],library.documents);
  const terminal=[...events].reverse().find(e=>['completed','failed','cancelled'].includes(e.event_type));
  const activity=activitySummary({...row,observed_model_calls:calls.length});
  if(events.some(event=>event.event_type==='started')){activity.lastExecutionMs=activity.elapsedMs;activity.elapsedMs=cumulativeExecutionTime(events,row);activity.timingEstimated=false;activity.timingScope='all-attempts';}
  if(terminal?.details.reasonCode&&!['queued','running','awaiting-budget'].includes(activity.state))activity.stopReason=terminal.details.reasonCode;
  return {activity,historyAvailable:events.length>0,events:events.map(e=>({sequence:Number(e.sequence),attempt:e.attempt,type:e.event_type,phase:e.phase,details:e.details,createdAt:iso(e.created_at)})),
    modelCalls:calls.length?calls:legacyCalls,modelHistoryComplete:calls.length>0,
    warnings:(row.result?.warnings||[]).map(publicText),
    citationSummary:citations.summary,citationGroups:citations.groups.map(g=>({...g,citations:g.citations.map(({text,...c})=>c)}))};
}
