import {query,withTransaction} from './database.mjs';
import {validateMeasurementResult,assessMeasurementResult,measurementContextHash} from '../services/measurement-result-policy.mjs';
import {experimentHash} from '../services/workspace-experiment-policy.mjs';
import {readExperimentRawFile,listExperimentRawFiles} from '../services/experiment-raw-files.mjs';
import {recordMeasurementRevisionWithClient} from './research-state-repository.mjs';
import {workspaceExperimentMaterialState} from './workspace-experiment-repository.mjs';
import {scanForSensitiveData} from '@auto-r/agent';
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
export async function saveMeasurementResult(projectId,experimentId,payload){
 if(!payload||JSON.stringify(payload).length>90000||!Array.isArray(payload.input?.files)||payload.input.files.length>12||payload.researcherConfirmed!==true||!Number.isInteger(payload.expectedVersion)||typeof payload.contextHash!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(payload.requestId||'')||typeof payload.reason!=='string'||!payload.reason.trim()||payload.reason.length>1200||!scanForSensitiveData(payload).safe)throw new Error('请确认实际测量、原始文件与判断范围，并填写记录／纠正说明。');
 // Verify original bytes, never just a claimed hash supplied by the browser.
 for(const file of payload.input?.files||[]){const raw=await readExperimentRawFile(projectId,file.fileId);if(raw.sha256!==file.sha256)throw new Error('原始文件版本不一致。');}
 await withTransaction(async client=>{
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`research-progress:${projectId}`]);
  const p=(await client.query("SELECT p.id FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND p.status='active' AND p.mode<>'public-sandbox' AND g.status='active' FOR UPDATE OF p FOR SHARE OF g",[projectId])).rows[0];if(!p)throw new Error('Select an active research project');
  const replay=(await client.query('SELECT r.request_hash,b.experiment_id FROM experiment_result_revisions r JOIN experiment_result_records b ON b.id=r.result_id WHERE r.project_id=$1 AND r.request_id=$2',[projectId,payload.requestId])).rows[0];if(replay){if(replay.experiment_id!==experimentId||replay.request_hash!==experimentHash(payload))throw new Error('同一结果提交请求不能修改内容。');return;}
  const c=await resultContext(client,projectId,experimentId);
  if(c.experiment.status==='withdrawn')throw new Error('该试验记录已撤回；请先核对并恢复记录后再登记结果。');
  if(c.version!==payload.expectedVersion||c.contextHash!==payload.contextHash)throw new Error('结果或假设已有更新，请保留输入并重新核对。');
  const input=validateMeasurementResult(payload.input,c.experiment.protocol);
  if(input.recordingMode==='prospective'&&new Date(input.observedAt)<new Date(c.experiment.approvedAt))throw new Error('观察早于方案批准时间，请明确标记为历史回放。');
  const analysis=assessMeasurementResult(input,c.experiment.protocol),previous=c.revisions[0];
  const sourceState=await workspaceExperimentMaterialState(client,projectId,c.experiment.protocol.proposalCandidateVersionId);
  const alreadyReconciled=previous?.analysis.reconciled&&previous.analysis.sourceContextHash===sourceState.hash&&previous.analysis.hypothesisApplications.every(a=>c.hypotheses.some(h=>h.id===a.hypothesisId&&h.current_version===a.afterVersion));
  if(previous?.input_hash===experimentHash(input)&&(!payload.reconcileHypotheses||alreadyReconciled))return;
  analysis.sourceContextHash=sourceState.hash;analysis.reconciled=payload.reconcileHypotheses===true;
  for(const f of input.files){const row=(await client.query('SELECT id FROM experiment_raw_files WHERE project_id=$1 AND id=$2 AND sha256=$3',[projectId,f.fileId,f.sha256])).rows[0];if(!row)throw new Error('原始文件绑定已失效。');}
  await recordMeasurementRevisionWithClient(client,projectId,{experiment:c.experiment,input,analysis,previous,base:c.base,requestId:payload.requestId,requestHash:experimentHash(payload),contextHash:c.contextHash,reason:payload.reason.trim(),inputHash:experimentHash(input),sourceChanged:sourceState.changed,reconcileHypotheses:payload.reconcileHypotheses===true});
 });
 return getMeasurementResult(projectId,experimentId);
}
