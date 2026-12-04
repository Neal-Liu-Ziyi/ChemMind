import crypto from 'node:crypto';
import {minimumHypothesesForResearchMode} from '@auto-r/contracts/experiment-design';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {query,withTransaction} from './database.mjs';
import {scanForSensitiveData} from '@auto-r/agent';
import {experimentHash} from '../services/workspace-experiment-policy.mjs';
import {evaluateResearchAcceptance,actualChannelExecution} from '../services/research-acceptance-policy.mjs';
import {workspaceExperimentMaterialState,currentWorkspaceDraftSummary} from './workspace-experiment-repository.mjs';
import {currentProjectBatchReports} from './experiment-batch-repository.mjs';
import {projectResultSource} from '../services/project-result-sources.mjs';
import {readExperimentRawFile} from '../services/experiment-raw-files.mjs';

const verifierScript=fileURLToPath(new URL('../../../../scripts/verify-research-recovery.mjs',import.meta.url));
const runFile=promisify(execFile);
const stamp=v=>v instanceof Date?v.toISOString():v;

// This snapshot is read independently in a fresh process. It has no wall-clock
// timestamps, model calls, scientific writes or synthetic acceptance booleans.
export async function readResearchAcceptanceSnapshot(projectId,client){
 if(!client)return withTransaction(async c=>{await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');return readResearchAcceptanceSnapshot(projectId,c);});
 const project=(await client.query('SELECT p.id,p.status,p.mode,g.status AS program_status FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1',[projectId])).rows[0];
 if(!project)throw new Error('Project not found');
 const brief=(await client.query('SELECT id,current_version,status,researcher_confirmed FROM research_briefs WHERE project_id=$1',[projectId])).rows[0]||null;
 const approval=(await client.query('SELECT a.*,v.input,v.source_context FROM research_experiment_approvals a JOIN research_experiment_plan_versions v ON v.id=a.version_id WHERE a.project_id=$1 ORDER BY a.created_at DESC,a.id DESC LIMIT 1',[projectId])).rows[0]||null;
 const expected=approval?.records.experiments||[],experimentIds=expected.map(e=>e.experimentId);
 const workspace=(await client.query('SELECT experiments FROM research_workspaces WHERE project_id=$1',[projectId])).rows[0];
 const experiments=(workspace?.experiments||[]).filter(e=>experimentIds.includes(e.id)).sort((a,b)=>a.id.localeCompare(b.id));
 const results=experimentIds.length?(await client.query('SELECT * FROM current_experiment_results WHERE project_id=$1 AND experiment_id=ANY($2::text[]) ORDER BY id',[projectId,experimentIds])).rows:[];
 const material=approval?await workspaceExperimentMaterialState(client,projectId,approval.version_id):{changed:true,hash:null};
 const wantedHypotheses=approval?.input.hypothesisIds||[];
 const hypotheses=wantedHypotheses.length?(await client.query('SELECT h.id,h.current_version,h.status,h.statement,v.change_source FROM hypotheses h JOIN hypothesis_versions v ON v.hypothesis_id=h.id AND v.version=h.current_version WHERE h.project_id=$1 AND h.id=ANY($2::text[]) ORDER BY h.id',[projectId,wantedHypotheses])).rows:[];
 const {bindHypothesisDefinitionVersions}=await import('./hypothesis-definition-versions.mjs');
 const definedHypotheses=await bindHypothesisDefinitionVersions(client,projectId,hypotheses),sourceHypotheses=approval?await bindHypothesisDefinitionVersions(client,projectId,approval.source_context.hypotheses):[];
 const fileChecks=new Map();let fileBytes=0,filesBounded=false;
 const resultRecords=[];
 for(const result of results){
  const experiment=experiments.find(e=>e.id===result.experiment_id),source=projectResultSource(projectId,result,experiment?.protocol),input=result.provenance?.measurementInput;
  const files=[];
  for(const f of input?.files||[]){
   if(!fileChecks.has(f.fileId)){
    const metadata=(await client.query('SELECT byte_size FROM experiment_raw_files WHERE project_id=$1 AND id=$2',[projectId,f.fileId])).rows[0];
    if(fileChecks.size>=64||fileBytes+Number(metadata?.byte_size||0)>100*1024*1024){filesBounded=true;files.push({id:f.fileId,valid:false,reason:'verification-file-limit'});continue;}
    try{const raw=await readExperimentRawFile(projectId,f.fileId);fileBytes+=Number(raw.byte_size);fileChecks.set(f.fileId,{id:f.fileId,sha256:raw.sha256,valid:true});}
    catch{fileChecks.set(f.fileId,{id:f.fileId,valid:false,reason:'original-file-unavailable-or-changed'});}
   }
   const checked=fileChecks.get(f.fileId);files.push({...checked,valid:checked.valid&&checked.sha256===f.sha256});
  }
  const identity=expected.find(e=>e.experimentId===result.experiment_id);
  const approvedRun=approval?.proposal.experiment.design.runs.find(r=>r.id===identity?.runId);
  const identityValid=!!identity&&!!approvedRun&&experiment?.status==='completed'&&experiment.protocol?.proposalHash===approval.proposal.proposalHash&&experiment.protocol?.proposalCandidateVersionId===approval.version_id&&experimentHash(experiment.protocol.designRun)===experimentHash(approvedRun)&&experiment.protocol.replicateIndex===identity.replicate;
  resultRecords.push({id:result.id,version:result.current_version,experimentId:result.experiment_id,evidenceId:result.evidence_id,sourceHash:source?.sourceHash||null,usable:source?.usable===true,identityValid,confirmed:result.researcher_confirmed===true,origin:input?.origin||null,recordingMode:input?.recordingMode||null,observedAt:stamp(result.observed_at),recordedAt:stamp(result.recorded_at),files});
 }
 const batches=approval?await currentProjectBatchReports(client,projectId):[];
 const actions=(await client.query("SELECT id,kind,input_hash,input,result,updated_at FROM research_action_runs WHERE project_id=$1 AND state='completed' ORDER BY updated_at DESC,id LIMIT 50",[projectId])).rows;
 const analysisHypothesisIds=[...new Set(actions.filter(a=>a.kind==='analyze-data').flatMap(a=>(a.input.hypotheses||[]).map(h=>String(h.id).replace(/^hypothesis:/,''))))];
 const analysisHypotheses=analysisHypothesisIds.length?(await client.query('SELECT id,current_version,status FROM hypotheses WHERE project_id=$1 AND id=ANY($2::text[]) ORDER BY id',[projectId,analysisHypothesisIds])).rows:[];
 const analyses=actions.filter(a=>a.kind==='analyze-data'&&a.result?.version==='local-result-analysis-v2').map(a=>{
  const refs=a.input.results||[],bound=refs.filter(r=>resultRecords.some(c=>c.id===r.resultId&&c.version===r.version));
  return {id:a.id,inputHash:a.input_hash,resultHash:experimentHash(a.result),completedAt:stamp(a.updated_at),resultIds:bound.map(r=>r.resultId).sort(),current:refs.length>0&&bound.length===refs.length&&(a.input.hypotheses||[]).length>0&&a.input.hypotheses.every(h=>analysisHypotheses.some(current=>`hypothesis:${current.id}`===h.id&&current.current_version===h.version&&current.status!=='retired'))&&(a.input.batches||[]).length>0&&a.input.batches.every(b=>batches.some(c=>c.approvalId===b.approvalId&&c.inputHash===b.inputHash))};
 });
 const progress=(await client.query('SELECT version,state,automation,created_at FROM research_progress_versions WHERE project_id=$1 ORDER BY version DESC LIMIT 1',[projectId])).rows[0]||null;
 const draft=await currentWorkspaceDraftSummary(client,projectId);
 const draftRow=draft?(await client.query('SELECT v.id,v.created_at FROM research_experiment_plan_versions v JOIN research_experiment_plans p ON p.id=v.plan_id WHERE p.project_id=$1 AND p.review_id=$2 AND v.version=$3',[projectId,draft.reviewId,draft.version])).rows[0]:null;
 const jobs=(await client.query("SELECT id,result FROM research_chat_jobs WHERE project_id=$1 AND state='completed' ORDER BY sequence DESC LIMIT 50",[projectId])).rows;
 const completedChannels=jobs.filter(j=>actualChannelExecution([j.result])).map(j=>({id:j.id,executionHash:experimentHash(j.result.searchExecution)}));
 const executedActions=actions.filter(a=>a.result?.checks?.length||a.result?.sources?.length).map(a=>({id:a.id,kind:a.kind,inputHash:a.input_hash,resultHash:experimentHash(a.result)}));
 const snapshot={version:'research-acceptance-evidence-v1',project,brief,approval:approval?{id:approval.id,versionId:approval.version_id,researchMode:approval.input.researchMode,sourceReviewedAt:material.sourceReview?stamp(material.sourceReview.createdAt):null,createdAt:stamp(approval.created_at),proposalHash:approval.proposal.proposalHash,planned:expected.length,hypothesisIds:wantedHypotheses,sourceHypotheses}:null,material,hypotheses:definedHypotheses,results:resultRecords,analyses,filesBounded,
  progress:progress?{version:progress.version,state:progress.state,outcomeSnapshot:progress.automation.outcomeSnapshot||null,createdAt:stamp(progress.created_at)}:null,
  draft:draft?{...draft,id:draftRow?.id,createdAt:stamp(draftRow?.created_at)}:null,completedChannels,executedActions};
 return {...snapshot,snapshotHash:experimentHash(snapshot)};
}

export function acceptanceEvidenceGates(snapshot){
 const minimumHypotheses=minimumHypothesesForResearchMode(snapshot.approval?.researchMode);
 const a=snapshot.approval,results=snapshot.results,available=results.filter(r=>r.usable&&r.identityValid&&r.confirmed&&r.origin==='project-experiment'&&r.recordingMode==='prospective'&&r.files.length>0&&r.files.every(f=>f.valid)&&new Date(r.observedAt)>=new Date(a?.createdAt)&&(!a?.sourceReviewedAt||new Date(r.observedAt)>=new Date(a.sourceReviewedAt)));
 const analyses=snapshot.analyses.filter(a=>a.current&&a.resultIds.some(id=>available.some(r=>r.id===id)));
 const sourceIds=new Set(available.flatMap(r=>[`result:${r.id}:v${r.version}`,`evidence:${r.evidenceId}`]));
 const progress=snapshot.progress,linkedProgress=progress&&analyses.some(a=>new Date(progress.createdAt)>new Date(a.completedAt))&&progress.state.decisionNote?.trim()&&[
  ...(progress.state.nextAction?.sourceIds||[]),...(progress.state.baseline?.sourceIds||[]),...(progress.state.questions||[]).flatMap(q=>q.sourceIds||[])
 ].some(id=>sourceIds.has(id))&&available.some(r=>progress.outcomeSnapshot?.results?.some(s=>s.id===r.id&&s.version===r.version));
 const draft=snapshot.draft,linkedDraft=draft&&draft.status!=='needs-review'&&draft.sourceIds.some(id=>sourceIds.has(id))&&analyses.some(a=>new Date(draft.createdAt)>new Date(a.completedAt));
 return {briefApproved:snapshot.brief?.status==='approved'&&snapshot.brief.researcher_confirmed===true,sourceIsolation:!!a&&!snapshot.material.changed&&!snapshot.filesBounded&&results.every(r=>r.files.every(f=>f.valid)),actualChannels:snapshot.completedChannels.length>0||snapshot.executedActions.length>0,
  hypothesesReviewed:!!a&&minimumHypotheses!==null&&a.hypothesisIds.length>=minimumHypotheses&&new Set(a.hypothesisIds).size===a.hypothesisIds.length&&a.hypothesisIds.every(id=>snapshot.hypotheses.some(h=>h.id===id&&h.status!=='retired'&&(a.sourceHypotheses||[]).some(old=>old.id===id&&(old.definitionVersion??old.version)>0&&(old.definitionVersion??old.version)===(h.definitionVersion??h.current_version)&&old.statement===h.statement))),experimentApproved:!!a&&a.planned>0,
  externalResult:!!a&&available.length===a.planned,resultAnalysis:!!a&&analyses.some(x=>available.every(r=>x.resultIds.includes(r.id)))&&available.length===a.planned,planUpdated:!!(linkedProgress||linkedDraft)};
}

export async function getResearchAcceptance(projectId,suppliedSnapshot){
 const snapshot=suppliedSnapshot||await readResearchAcceptanceSnapshot(projectId);
 const recovery=(await query('SELECT id,created_at,verifier FROM research_recovery_verifications WHERE project_id=$1 AND snapshot_hash=$2 ORDER BY created_at DESC LIMIT 1',[projectId,snapshot.snapshotHash])).rows[0]||null;
 const review=(await query('SELECT id,snapshot_hash,decision,reason,baseline,created_at FROM research_acceptance_reviews WHERE project_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1',[projectId])).rows[0]||null;
 const currentReview=review?.snapshot_hash===snapshot.snapshotHash?review:null;
 return {...evaluateResearchAcceptance({...acceptanceEvidenceGates(snapshot),restartRecovery:!!recovery,researcherReviewed:currentReview?.decision==='accepted'}),snapshotHash:snapshot.snapshotHash,approvalId:snapshot.approval?.id||null,editable:snapshot.project.status==='active'&&snapshot.project.program_status==='active'&&snapshot.project.mode!=='public-sandbox',recovery,review:review?{...review,stale:!currentReview}:null,evidence:{material:snapshot.material,brief:snapshot.brief,approval:snapshot.approval,results:snapshot.results.map(({files,...r})=>({...r,originalFilesVerified:files.length>0&&files.every(f=>f.valid)})),analyses:snapshot.analyses,planVersion:snapshot.progress?.version||0,nextDraft:snapshot.draft,filesBounded:snapshot.filesBounded},recoveryScope:'A fresh process re-read the same database records and original-file hashes. This does not simulate every worker failure.'};
}
function validateRequest(payload){if(!payload||JSON.stringify(payload).length>12000||!/^[a-zA-Z0-9_-]{8,100}$/.test(payload.requestId||'')||typeof payload.snapshotHash!=='string'||!scanForSensitiveData(payload).safe)throw new Error('请刷新当前验收依据后重试。');}
const active=s=>{if(s.project.status!=='active'||s.project.program_status!=='active'||s.project.mode==='public-sandbox')throw new Error('Select an active research project');};
export async function verifyResearchRecovery(projectId,payload){
 validateRequest(payload);const requestHash=experimentHash(payload),old=(await query('SELECT * FROM research_recovery_verifications WHERE project_id=$1 AND request_id=$2',[projectId,payload.requestId])).rows[0];
 if(old){if(old.request_hash!==requestHash)throw new Error('同一核验请求不能改变内容。');return getResearchAcceptance(projectId);}
 const before=await readResearchAcceptanceSnapshot(projectId);active(before);if(before.snapshotHash!==payload.snapshotHash)throw new Error('验收依据已变化，请刷新后核验。');
 const challenge=crypto.randomUUID(),environment=Object.fromEntries(['PATH','HOME','TMPDIR','DATABASE_URL','DATABASE_SSL','AUTO_R_WORKSPACE_SCHEMA','AUTO_R_UPLOADS_ROOT'].filter(k=>process.env[k]!==undefined).map(k=>[k,process.env[k]]));
 const child=await runFile(process.execPath,[verifierScript,projectId,challenge],{env:environment,timeout:60000,maxBuffer:1024*1024});
 const verification=JSON.parse(child.stdout.trim());
 if(verification.version!=='research-persistence-verifier-v1'||verification.challenge!==challenge||verification.projectId!==projectId||verification.snapshotHash!==before.snapshotHash||!Number.isInteger(verification.processId)||verification.processId===process.pid)throw new Error('新进程读取结果与当前验收快照不一致，请重试。');
 await withTransaction(async client=>{
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`research-progress:${projectId}`]);
  const prior=(await client.query('SELECT request_hash FROM research_recovery_verifications WHERE project_id=$1 AND request_id=$2',[projectId,payload.requestId])).rows[0];if(prior){if(prior.request_hash!==requestHash)throw new Error('同一核验请求不能改变内容。');return;}
  const current=await readResearchAcceptanceSnapshot(projectId,client);active(current);if(current.snapshotHash!==before.snapshotHash)throw new Error('核验期间研究记录已变化，请重新核验。');
  await client.query('INSERT INTO research_recovery_verifications(id,project_id,snapshot_hash,snapshot,verifier,request_id,request_hash) VALUES($1,$2,$3,$4,$5,$6,$7)',[`RREC-${crypto.randomUUID()}`,projectId,before.snapshotHash,before,verification,payload.requestId,requestHash]);
 });
 return getResearchAcceptance(projectId);
}
export async function reviewResearchAcceptance(projectId,payload){
 validateRequest(payload);if(!['accepted','changes-required'].includes(payload.decision)||payload.researcherConfirmed!==true||typeof payload.reason!=='string'||!payload.reason.trim()||payload.reason.length>2000||!payload.baseline||Object.keys(payload.baseline).some(k=>!['expected','observed','limitations'].includes(k))||['expected','observed','limitations'].some(k=>typeof payload.baseline[k]!=='string'||!payload.baseline[k].trim()||payload.baseline[k].length>2000))throw new Error('请填写预期、实际观察、限制和审阅说明，并明确确认。');
 await withTransaction(async client=>{
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`research-progress:${projectId}`]);
  const old=(await client.query('SELECT request_hash FROM research_acceptance_reviews WHERE project_id=$1 AND request_id=$2',[projectId,payload.requestId])).rows[0];if(old){if(old.request_hash!==experimentHash(payload))throw new Error('同一审阅请求不能改变内容。');return;}
  const snapshot=await readResearchAcceptanceSnapshot(projectId,client);active(snapshot);if(snapshot.snapshotHash!==payload.snapshotHash)throw new Error('研究记录已变化，请审阅新快照。');
  const recovery=(await client.query('SELECT id FROM research_recovery_verifications WHERE project_id=$1 AND snapshot_hash=$2 ORDER BY created_at DESC LIMIT 1',[projectId,snapshot.snapshotHash])).rows[0];if(!recovery)throw new Error('请先完成当前快照的新进程恢复核验。');
  if(payload.decision==='accepted'&&!evaluateResearchAcceptance({...acceptanceEvidenceGates(snapshot),restartRecovery:true}).technicalReady)throw new Error('当前研究周期仍有未满足的验收条件。');
  await client.query('INSERT INTO research_acceptance_reviews(id,project_id,verification_id,snapshot_hash,decision,reason,baseline,request_id,request_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[`RACC-${crypto.randomUUID()}`,projectId,recovery.id,snapshot.snapshotHash,payload.decision,payload.reason.trim(),payload.baseline,payload.requestId,experimentHash(payload)]);
 });return getResearchAcceptance(projectId);
}
