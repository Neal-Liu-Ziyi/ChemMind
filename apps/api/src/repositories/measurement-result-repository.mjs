import {query,withTransaction} from './database.mjs';
import {validateMeasurementResult,assessMeasurementResult,measurementContextHash} from '../services/measurement-result-policy.mjs';
import {experimentHash} from '../services/workspace-experiment-policy.mjs';
import {readExperimentRawFile,listExperimentRawFiles} from '../services/experiment-raw-files.mjs';
import {recordMeasurementRevisionWithClient} from './research-state-repository.mjs';
import {workspaceExperimentMaterialState} from './workspace-experiment-repository.mjs';
import {scanForSensitiveData} from '@auto-r/agent';
import {randomUUID} from 'node:crypto';
async function resultContext(client,projectId,experimentId){
 const p=(await client.query('SELECT p.id,p.status,p.mode,g.status AS program_status FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1',[projectId])).rows[0];if(!p)throw new Error('Project not found');
 const w=(await client.query('SELECT experiments FROM research_workspaces WHERE project_id=$1',[projectId])).rows[0];const experiment=w?.experiments.find(e=>e.id===experimentId);if(!experiment?.protocol?.designRun)throw new Error('当前项目没有这项分组实验记录。');
 const approval=(await client.query('SELECT * FROM research_experiment_approvals WHERE project_id=$1 AND version_id=$2',[projectId,experiment.protocol.proposalCandidateVersionId])).rows[0];
 const identity=approval?.records.experiments.find(e=>e.experimentId===experimentId),run=approval?.proposal.experiment.design.runs.find(r=>r.id===identity?.runId);
 if(!identity||!run||approval.proposal.proposalHash!==experiment.protocol.proposalHash||experimentHash(run)!==experimentHash(experiment.protocol.designRun)||identity.replicate!==experiment.protocol.replicateIndex)throw new Error('实验身份或批准条件不一致。');
 const base=(await client.query('SELECT * FROM experiment_result_records WHERE project_id=$1 AND experiment_id=$2',[projectId,experimentId])).rows[0]||null;
 if(base&&base.provenance.recordContract!=='measurement-result-v1')throw new Error('该实验已有旧格式结果，请通过原结果流程核对。');
 const revisions=base?(await client.query('SELECT * FROM experiment_result_revisions WHERE project_id=$1 AND result_id=$2 ORDER BY version DESC LIMIT 30',[projectId,base.id])).rows:[];
 const hypotheses=(await client.query('SELECT id,title,statement,status,current_version FROM hypotheses WHERE project_id=$1 AND id=ANY($2::text[]) ORDER BY id',[projectId,experiment.protocol.hypothesisBindings.map(h=>h.id)])).rows;
 const version=revisions[0]?.version||0;
 return {project:p,experiment,base,revisions,hypotheses,version,contextHash:measurementContextHash(experiment,hypotheses,version),editable:p.status==='active'&&p.program_status==='active'&&p.mode!=='public-sandbox'};
}
export async function getMeasurementResult(projectId,experimentId){
 const c=await resultContext({query},projectId,experimentId),sourceState=await workspaceExperimentMaterialState({query},projectId,c.experiment.protocol.proposalCandidateVersionId);return {...c,files:await listExperimentRawFiles(projectId),sourceChanged:sourceState.changed,sourceContextHash:sourceState.hash};
}
function validateSubmission(payload){
 if(!payload||JSON.stringify(payload).length>90000||!Array.isArray(payload.input?.files)||payload.input.files.length>12||payload.researcherConfirmed!==true||!Number.isInteger(payload.expectedVersion)||typeof payload.contextHash!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(payload.requestId||'')||typeof payload.reason!=='string'||!payload.reason.trim()||payload.reason.length>1200||!scanForSensitiveData(payload).safe)throw new Error('请确认实际测量、原始文件与判断范围，并填写记录／纠正说明。');
}
async function verifyOriginals(projectId,payload,verified=new Map()){
 // Verify original bytes, never just a claimed hash supplied by the browser.
 for(const file of payload.input.files){const raw=verified.get(file.fileId)||await readExperimentRawFile(projectId,file.fileId);if(raw.sha256!==file.sha256)throw new Error('原始文件版本不一致。');verified.set(file.fileId,{sha256:raw.sha256});}
}
async function lockProject(client,projectId){
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`research-progress:${projectId}`]);
  const p=(await client.query("SELECT p.id FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND p.status='active' AND p.mode<>'public-sandbox' AND g.status='active' FOR UPDATE OF p FOR SHARE OF g",[projectId])).rows[0];if(!p)throw new Error('Select an active research project');
}
async function prepareRevision(client,projectId,experimentId,payload){
  const replay=(await client.query('SELECT r.request_hash,r.id AS revision_id,r.result_id,r.version,b.experiment_id FROM experiment_result_revisions r JOIN experiment_result_records b ON b.id=r.result_id WHERE r.project_id=$1 AND r.request_id=$2',[projectId,payload.requestId])).rows[0];if(replay){if(replay.experiment_id!==experimentId||replay.request_hash!==experimentHash(payload))throw new Error('同一结果提交请求不能修改内容。');return {receipt:{experimentId,resultId:replay.result_id,revisionId:replay.revision_id,version:replay.version,status:'recorded'}};}
  const c=await resultContext(client,projectId,experimentId);
  if(c.experiment.status==='withdrawn')throw new Error('该试验记录已撤回；请先核对并恢复记录后再登记结果。');
  if(c.version!==payload.expectedVersion||c.contextHash!==payload.contextHash)throw new Error('结果或假设已有更新，请保留输入并重新核对。');
  const input=validateMeasurementResult(payload.input,c.experiment.protocol);
  if(input.recordingMode==='prospective'&&new Date(input.observedAt)<new Date(c.experiment.approvedAt))throw new Error('观察早于方案批准时间，请明确标记为历史回放。');
  const analysis=assessMeasurementResult(input,c.experiment.protocol),previous=c.revisions[0];
  const sourceState=await workspaceExperimentMaterialState(client,projectId,c.experiment.protocol.proposalCandidateVersionId);
  if(input.recordingMode==='prospective'&&sourceState.sourceReview&&new Date(input.observedAt)<new Date(sourceState.sourceReview.createdAt))throw new Error('观察早于来源补审时间，不能记为补审后的实测结果。');
  const alreadyReconciled=previous?.analysis.reconciled&&previous.analysis.sourceContextHash===sourceState.hash&&previous.analysis.hypothesisApplications.every(a=>c.hypotheses.some(h=>h.id===a.hypothesisId&&h.current_version===a.afterVersion));
  if(previous?.input_hash===experimentHash(input)&&(!payload.reconcileHypotheses||alreadyReconciled))return {receipt:{experimentId,resultId:c.base.id,revisionId:previous.id,version:previous.version,status:'unchanged'}};
  analysis.sourceContextHash=sourceState.hash;analysis.reconciled=payload.reconcileHypotheses===true;
  for(const f of input.files){const row=(await client.query('SELECT id FROM experiment_raw_files WHERE project_id=$1 AND id=$2 AND sha256=$3',[projectId,f.fileId,f.sha256])).rows[0];if(!row)throw new Error('原始文件绑定已失效。');}
  return {write:{experiment:c.experiment,input,analysis,previous,base:c.base,requestId:payload.requestId,requestHash:experimentHash(payload),contextHash:c.contextHash,reason:payload.reason.trim(),inputHash:experimentHash(input),sourceChanged:sourceState.changed,reconcileHypotheses:payload.reconcileHypotheses===true}};
}
async function persistRevision(client,projectId,prepared){
 if(prepared.receipt)return prepared.receipt;
 const saved=await recordMeasurementRevisionWithClient(client,projectId,prepared.write);
 return {experimentId:prepared.write.experiment.id,resultId:saved.resultId,revisionId:saved.revisionId,version:saved.version,status:'recorded'};
}
export async function saveMeasurementResult(projectId,experimentId,payload){
 validateSubmission(payload);await verifyOriginals(projectId,payload);
 await withTransaction(async client=>{
  await lockProject(client,projectId);
  await persistRevision(client,projectId,await prepareRevision(client,projectId,experimentId,payload));
 });
 return getMeasurementResult(projectId,experimentId);
}

export async function saveMeasurementBatch(projectId,payload){
 if(!payload||JSON.stringify(payload).length>8*1024*1024||!Array.isArray(payload.entries)||payload.entries.length<1||payload.entries.length>200||!/^[a-zA-Z0-9_-]{8,100}$/.test(payload.requestId||'')||payload.researcherConfirmed!==true||new Set(payload.entries.map(e=>e?.experimentId)).size!==payload.entries.length)throw new Error('请核对 1 至 200 项不同实验的结果后提交。');
 const submissions=payload.entries.map(entry=>{
  if(typeof entry?.experimentId!=='string'||entry.experimentId.length>100||!entry.experimentId)throw new Error('批量结果的实验身份无效。');
  const input={...entry,requestId:`MBR-${experimentHash({requestId:payload.requestId,experimentId:entry.experimentId}).replace(/^sha256:/,'')}`};delete input.experimentId;validateSubmission(input);
  return {experimentId:entry.experimentId,payload:input};
 });
 return withTransaction(async client=>{
  await lockProject(client,projectId);
  const requestHash=experimentHash(payload),replay=(await client.query('SELECT * FROM measurement_batch_receipts WHERE project_id=$1 AND request_id=$2',[projectId,payload.requestId])).rows[0];
  if(replay){if(replay.request_hash!==requestHash)throw new Error('同一批结果的重试不能修改内容，请重新核对后提交。');return replay;}
  // Bind every experiment to the same pre-write state. An earlier result in
  // this transaction may advance shared hypotheses; it must not invalidate a
  // later entry that the researcher reviewed in the same submission.
  await client.query('SELECT id FROM hypotheses WHERE project_id=$1 ORDER BY id FOR UPDATE',[projectId]);
  const verified=new Map(),prepared=[];
  for(const entry of submissions){try{
   await verifyOriginals(projectId,entry.payload,verified);
   prepared.push(await prepareRevision(client,projectId,entry.experimentId,entry.payload));
  }catch(error){throw new Error(`${entry.experimentId}：${error.message} 本批结果均未保存。`);}}
  const records=[];for(const entry of prepared)records.push(await persistRevision(client,projectId,entry));
  return (await client.query('INSERT INTO measurement_batch_receipts(id,project_id,request_id,request_hash,records) VALUES($1,$2,$3,$4,$5) RETURNING *',[`MBT-${randomUUID()}`,projectId,payload.requestId,requestHash,JSON.stringify(records)])).rows[0];
 });
}
