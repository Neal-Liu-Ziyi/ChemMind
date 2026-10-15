import {query,withTransaction} from './database.mjs';
import {scanForSensitiveData} from '@auto-r/agent';

export function normalizeActivityDetails(details) {
  const normalized={...(details||{})};
  if(Number.isSafeInteger(normalized.queries)&&normalized.queries>=0){
    normalized.queryCount=normalized.queries;
    delete normalized.queries;
  }else if(Array.isArray(normalized.queries)){
    normalized.queries=normalized.queries.filter(q=>typeof q==='string');
  }else delete normalized.queries;
  return normalized;
}

export async function appendActivity(client,jobId,attempt,eventType,phase=null,details={}) {
  // Activity stores compact observations and call metadata, never model prompts or responses.
  const safe={};
  for(const key of ['round','candidates','acquired','pages','mode','inspectedPapers','chunks','sourceTokens','activeBatches','batchConcurrency','completedBatches','totalBatches','queries','callId','model','schema','inputTokens','outputTokens','cachedTokens','durationMs','reasonCode','retryAttempt','retryAfterMs','partial','budgetBefore','budgetAfter']) {
    if(details[key]!==undefined)safe[key]=details[key];
  }
  if(Array.isArray(safe.queries))safe.queries=safe.queries.slice(0,3).map(q=>String(q).slice(0,350));
  const normalized=normalizeActivityDetails(safe);
  if(!scanForSensitiveData(normalized).safe)throw new Error('Activity metadata contains credential-like content');
  await client.query(`INSERT INTO research_chat_activity_events(job_id,attempt,event_type,phase,details) VALUES($1,$2,$3,$4,$5::jsonb)`,[jobId,attempt||0,eventType,phase,JSON.stringify(normalized)]);
}
export async function recordChatModelActivity(job,eventType,details) {
  return withTransaction(async client=>{
    const owned=await client.query(`SELECT activity_attempt FROM research_chat_jobs WHERE id=$1 AND lease_token=$2 AND state='running' AND lease_until>NOW() AND NOT cancel_requested FOR UPDATE`,[job.id,job.leaseToken]);
    if(!owned.rowCount)throw new Error('Task stopped or lease lost');
    await appendActivity(client,job.id,owned.rows[0].activity_attempt,eventType,null,details);
  });
}
export async function listResearchActivities(projectId,{before=null,limit=30}={}) {
  if(before!==null&&!/^\d+$/.test(String(before)))throw new Error('Invalid activity cursor');
  const max=Math.min(50,Math.max(1,Number(limit)||30));
  const p=await query('SELECT id FROM projects WHERE id=$1',[projectId]);if(!p.rowCount)throw new Error('Project not found');
  const rows=await query(`SELECT j.id,j.sequence,j.project_id,j.session_id,j.message,j.state,j.phase,j.chat_purpose,j.cancel_requested,
    j.created_at,j.updated_at,j.activity_attempt,j.execution_started_at,j.execution_ended_at,j.error_message,
    j.progress-'literatureAcquisition' AS progress,
    jsonb_build_object('kind',j.result->'kind','partial',j.result->'partial','statistics',j.result->'statistics','stopReason',j.result->'stopReason','warnings',j.result->'warnings',
      'legacyModelCalls',jsonb_array_length(COALESCE(j.result->'modelCalls','[]'::jsonb))) AS result,
    (SELECT COUNT(*)::int FROM research_chat_activity_events e WHERE e.job_id=j.id AND e.event_type='model-started') AS observed_model_calls
    FROM research_chat_jobs j WHERE j.project_id=$1 AND ($2::bigint IS NULL OR j.sequence<$2)
    ORDER BY j.sequence DESC LIMIT $3`,[projectId,before,max+1]);
  const counts=await query(`SELECT CASE WHEN state='failed' AND error_message ~* '(token budget|model budget)' THEN 'awaiting-budget' ELSE state END AS state,COUNT(*)::int AS count FROM research_chat_jobs WHERE project_id=$1 GROUP BY 1`,[projectId]);
  const runs=await query('SELECT COUNT(*)::int AS count FROM agent_runs WHERE project_id=$1',[projectId]);
  return {rows:rows.rows.slice(0,max),counts:Object.fromEntries(counts.rows.map(r=>[r.state,r.count])),legacyRunCount:runs.rows[0].count,nextCursor:rows.rows.length>max?String(rows.rows[max-1].sequence):null};
}
export async function getResearchActivity(projectId,jobId) {
  const r=await query('SELECT * FROM research_chat_jobs WHERE project_id=$1 AND id=$2',[projectId,jobId]);
  if(!r.rowCount)throw new Error('Research activity not found in this project');
  const events=await query('SELECT * FROM research_chat_activity_events WHERE job_id=$1 ORDER BY sequence',[jobId]);
  return {row:r.rows[0],events:events.rows};
}
