import crypto from 'node:crypto';
import {query,withTransaction} from './database.mjs';
import {scanForSensitiveData} from '@auto-r/agent';
import {experimentHash} from '../services/workspace-experiment-policy.mjs';
import {analyzeExperimentBatch,batchInputHash,BATCH_ANALYSIS_VERSION} from '../services/experiment-batch-policy.mjs';
async function snapshot(client,projectId,approvalId){
 const row=(await client.query(`SELECT a.*,w.experiments AS all_experiments,
  COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM current_experiment_results r WHERE r.project_id=a.project_id AND r.experiment_id IN(SELECT i->>'experimentId' FROM jsonb_array_elements(a.records->'experiments') i)),'[]'::jsonb) AS results
  FROM research_experiment_approvals a JOIN research_workspaces w ON w.project_id=a.project_id WHERE a.project_id=$1 AND a.id=$2`,[projectId,approvalId])).rows[0];
 if(!row)throw new Error('当前项目没有这份批准批次。');
 const ids=new Set(row.records.experiments.map(e=>e.experimentId)),experiments=row.all_experiments.filter(e=>ids.has(e.id));
 const stateHash=experimentHash(experiments.map(e=>({id:e.id,status:e.status,proposalHash:e.protocol?.proposalHash,resultVersion:row.results.find(r=>r.experiment_id===e.id)?.current_version||0})));
 return {approval:row,experiments,results:row.results,stateHash,inputHash:batchInputHash(row,experiments,row.results)};
}
export async function listExperimentBatches(projectId,planId=null){
 return (await query('SELECT a.id,a.plan_id,a.version_id,v.version,a.proposal->>\'objective\' AS objective,a.records->>\'total\' AS planned,a.created_at FROM research_experiment_approvals a JOIN research_experiment_plan_versions v ON v.id=a.version_id WHERE a.project_id=$1 AND ($2::text IS NULL OR a.plan_id=$2) ORDER BY a.created_at DESC LIMIT 30',[projectId,planId])).rows;
}
export async function getExperimentBatch(projectId,approvalId){
 const s=await snapshot({query},projectId,approvalId),p=(await query('SELECT p.status,p.mode,g.status AS program_status FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1',[projectId])).rows[0];
 const stored=(await query('SELECT id,created_at FROM research_batch_analyses WHERE approval_id=$1 AND input_hash=$2',[approvalId,s.inputHash])).rows[0]||null;
 const events=(await query('SELECT id,operation,records,reason,created_at FROM experiment_record_events WHERE project_id=$1 AND approval_id=$2 ORDER BY created_at DESC LIMIT 50',[projectId,approvalId])).rows;
 return {approvalId,stateHash:s.stateHash,report:analyzeExperimentBatch(s.approval,s.experiments,s.results),analysisId:stored?.id||null,updatedAt:stored?.created_at||null,editable:p.status==='active'&&p.program_status==='active'&&p.mode!=='public-sandbox',experiments:s.approval.records.experiments.map(i=>({...i,status:s.experiments.find(e=>e.id===i.experimentId)?.status||'unavailable'})),events};
}
export async function currentProjectBatchReports(client,projectId){
 const approvals=(await client.query('SELECT id FROM research_experiment_approvals WHERE project_id=$1 ORDER BY created_at DESC LIMIT 8',[projectId])).rows;
 const reports=[];for(const a of approvals){const s=await snapshot(client,projectId,a.id),r=analyzeExperimentBatch(s.approval,s.experiments,s.results);reports.push({approvalId:a.id,inputHash:s.inputHash,report:{version:r.version,state:r.state,statuses:r.statuses,issues:r.issues,groups:r.groups.slice(0,24).map(g=>({key:g.key,runId:g.runId,metricName:g.compatibility.metricName,unit:g.compatibility.unit,count:g.count,mean:g.mean,sampleSd:g.sampleSd,notDetected:g.notDetected,invalid:g.invalid,distinctSamples:g.distinctSamples,min:g.min,max:g.max,plannedCount:g.plannedCount,completeNumericCoverage:g.completeNumericCoverage,repeatedSampleIdentity:g.repeatedSampleIdentity,missingSampleIdentities:g.missingSampleIdentities,reportedUncertaintyCount:g.reportedUncertaintyCount,reportedUncertaintyRange:g.reportedUncertaintyRange})),comparisons:r.comparisons.slice(0,24),omittedComparisons:Math.max(0,r.comparisons.length-24),omittedGroups:Math.max(0,r.groups.length-24),sourceRevisions:r.sourceRevisions,authority:r.authority}});}return reports;
}
export async function controlExperimentRecords(projectId,approvalId,payload){
 if(!payload||!['withdraw','reinstate'].includes(payload.operation)||payload.researcherConfirmed!==true||payload.operation==='withdraw'&&payload.confirmedNotPerformed!==true||!Array.isArray(payload.experimentIds)||!payload.experimentIds.length||payload.experimentIds.length>200||new Set(payload.experimentIds).size!==payload.experimentIds.length||typeof payload.stateHash!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(payload.requestId||'')||typeof payload.reason!=='string'||!payload.reason.trim()||payload.reason.length>1200||!scanForSensitiveData(payload).safe)throw new Error('请明确选择试验，确认执行状态并填写原因。');
 await withTransaction(async client=>{
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`research-progress:${projectId}`]);
  const active=(await client.query("SELECT p.id FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND p.status='active' AND p.mode<>'public-sandbox' AND g.status='active' FOR UPDATE OF p FOR SHARE OF g",[projectId])).rowCount;if(!active)throw new Error('Select an active research project');
  const prior=(await client.query('SELECT approval_id,request_hash FROM experiment_record_events WHERE project_id=$1 AND request_id=$2',[projectId,payload.requestId])).rows[0];if(prior){if(prior.approval_id!==approvalId||prior.request_hash!==experimentHash(payload))throw new Error('同一状态请求不能修改内容。');return;}
  const s=await snapshot(client,projectId,approvalId);if(s.stateHash!==payload.stateHash)throw new Error('试验或结果状态已变化，请刷新后核对。');
  const from=payload.operation==='withdraw'?'awaiting-result':'withdrawn',to=payload.operation==='withdraw'?'withdrawn':'awaiting-result';
  const selected=payload.experimentIds.map(id=>s.experiments.find(e=>e.id===id));
  if(selected.some(e=>!e||e.status!==from||s.results.some(r=>r.experiment_id===e.id)))throw new Error('不能修改其他批次、已有结果或状态不匹配的试验。');
  const eventId=`EREC-${crypto.randomUUID()}`,at=new Date().toISOString(),ids=new Set(payload.experimentIds);
  const experiments=s.approval.all_experiments.map(e=>ids.has(e.id)?{...e,status:to,[payload.operation==='withdraw'?'withdrawal':'reinstatement']:{eventId,reason:payload.reason.trim(),at}}:e);
  const w=(await client.query('SELECT candidates FROM research_workspaces WHERE project_id=$1 FOR UPDATE',[projectId])).rows[0],candidateIds=new Set(selected.map(e=>e.candidateId));
  const candidates=w.candidates.map(c=>candidateIds.has(c.id)?{...c,status:payload.operation==='withdraw'?'deferred':'approved',reviewReason:payload.reason.trim()}:c);
  await client.query('UPDATE research_workspaces SET experiments=$2,candidates=$3,revision=revision+1,updated_at=NOW() WHERE project_id=$1',[projectId,JSON.stringify(experiments),JSON.stringify(candidates)]);
  await client.query('INSERT INTO experiment_record_events(id,project_id,approval_id,operation,records,reason,request_id,request_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[eventId,projectId,approvalId,payload.operation,JSON.stringify(selected.map(e=>({experimentId:e.id,from,to,proposalHash:e.protocol.proposalHash}))),payload.reason.trim(),payload.requestId,experimentHash(payload)]);
 });
 return getExperimentBatch(projectId,approvalId);
}
export async function refreshNextExperimentBatch(){
 return withTransaction(async client=>{
  const next=(await client.query('SELECT approval_id,project_id FROM research_batch_refresh_queue WHERE retry_at<=NOW() ORDER BY requested_at LIMIT 1')).rows[0];if(!next)return false;
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`research-progress:${next.project_id}`]);
  const pending=(await client.query('SELECT * FROM research_batch_refresh_queue WHERE approval_id=$1 AND retry_at<=NOW() FOR UPDATE SKIP LOCKED',[next.approval_id])).rows[0];if(!pending)return true;
  await client.query('SAVEPOINT batch_refresh');
  try{
   const p=(await client.query("SELECT p.id FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox'",[pending.project_id])).rows[0];
   if(p){const s=await snapshot(client,pending.project_id,pending.approval_id),report=analyzeExperimentBatch(s.approval,s.experiments,s.results);await client.query('INSERT INTO research_batch_analyses(id,project_id,approval_id,input_hash,report) VALUES($1,$2,$3,$4,$5) ON CONFLICT(approval_id,input_hash) DO NOTHING',[`BATCH-${crypto.randomUUID()}`,pending.project_id,pending.approval_id,s.inputHash,report]);}
   await client.query('DELETE FROM research_batch_refresh_queue WHERE approval_id=$1',[pending.approval_id]);
  }catch(e){await client.query('ROLLBACK TO SAVEPOINT batch_refresh');await client.query("UPDATE research_batch_refresh_queue SET failures=failures+1,retry_at=NOW()+INTERVAL '30 seconds' WHERE approval_id=$1",[pending.approval_id]);}
  return true;
 });
}
export async function queueBatchPolicyRefresh(){
 return (await query("INSERT INTO research_batch_refresh_queue(approval_id,project_id) SELECT a.id,a.project_id FROM research_experiment_approvals a JOIN projects p ON p.id=a.project_id JOIN research_programs g ON g.id=p.program_id WHERE p.status='active' AND g.status='active' AND p.mode<>'public-sandbox' AND NOT EXISTS(SELECT 1 FROM research_batch_analyses b WHERE b.approval_id=a.id AND b.report->>'version'=$1) ON CONFLICT DO NOTHING",[BATCH_ANALYSIS_VERSION])).rowCount;
}
export function startExperimentBatchLoop(){let stopped=false,busy=false;const tick=async()=>{if(stopped||busy)return;busy=true;try{await queueBatchPolicyRefresh();for(let n=0;n<4&&!stopped;n++)if(!await refreshNextExperimentBatch())break;}catch(e){console.error('Batch analysis deferred:',e.code||e.name);}finally{busy=false;}};const timer=setInterval(tick,5000);timer.unref();void tick();return()=>{stopped=true;clearInterval(timer);};}
