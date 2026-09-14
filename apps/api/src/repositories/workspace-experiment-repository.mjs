import crypto from 'node:crypto';
import {query,withTransaction} from './database.mjs';
import {researchProposalSources} from './research-proposal-repository.mjs';
import {experimentHash,experimentDraftFromReview,validateExperimentDraft,experimentReadiness,experimentMaterialHash,experimentMaterialChanges} from '../services/workspace-experiment-policy.mjs';
import {buildProjectExperimentProposal,scanForSensitiveData} from '@auto-r/agent';
import {commitWorkspaceExperimentsWithClient} from './research-state-repository.mjs';
import {currentRecordSources} from './current-record-sources.mjs';
import {hypothesisRelationDependencies} from './hypothesis-relation-dependencies.mjs';
import {bindHypothesisDefinitionVersions} from './hypothesis-definition-versions.mjs';
const id=prefix=>`${prefix}-${crypto.randomUUID()}`;
async function reviewRow(client,projectId,reviewId){const r=(await client.query('SELECT * FROM research_proposal_reviews WHERE project_id=$1 AND id=$2',[projectId,reviewId])).rows[0];if(!r)throw new Error('当前项目没有这份假设审阅记录。');return r;}
async function active(client,projectId){
 const p=(await client.query("SELECT p.id FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox' FOR UPDATE OF p FOR SHARE OF g",[projectId])).rows[0];
 if(!p)throw new Error('请先选择处于活动状态的研究项目。');
}
async function context(client,projectId,review,input,relationOptions={}){
 const p=(await client.query('SELECT p.id,p.name,p.status,p.mode,p.objective,p.constraints,p.success_criteria,p.budget_notes,p.safety_constraints,p.stop_conditions,g.status AS program_status FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1',[projectId])).rows[0];
 if(!p)throw new Error('Project not found');
 const brief=(await client.query('SELECT id,current_version,objective,scope,exclusions,success_criteria,research_mode,status,resource_limits,budget_notes,safety_boundaries,approved_sources,information_cutoff FROM research_briefs WHERE project_id=$1',[projectId])).rows[0]||null;
 const intake=(await client.query('SELECT version,fields FROM research_project_intakes WHERE project_id=$1',[projectId])).rows[0]||null;
 const progress=(await client.query('SELECT state FROM research_progress_versions WHERE project_id=$1 ORDER BY version DESC LIMIT 1',[projectId])).rows[0]?.state||null;
 const hypotheses=(await client.query('SELECT id,title,statement,status,current_version AS version FROM hypotheses WHERE project_id=$1 ORDER BY (id=ANY($2::text[])) DESC,updated_at DESC,id LIMIT 100',[projectId,input.hypothesisIds])).rows;
 const relations=await hypothesisRelationDependencies(client,projectId,input.hypothesisIds,relationOptions);
 for(const h of hypotheses)if(relations.has(h.id))Object.assign(h,relations.get(h.id));
 const usesResults=review.source_snapshot.proposal.hypotheses.some(h=>h.evidence?.some(e=>['project-result','project-structure'].includes(e.kind)));
 const selection=review.origin==='record-selection'||usesResults?await currentRecordSources(client,projectId,[...new Set(review.records.evidence.map(e=>e.recordId))]):null;
 const sourceRecords=selection?selection.records.map(e=>({id:e.id,basis:e.evidence_basis,summary:e.summary,locator:e.source_locator,available_to_system_at:e.available_to_system_at})):(await client.query('SELECT id,evidence_basis AS basis,summary,source_locator AS locator,available_to_system_at FROM evidence_records WHERE project_id=$1 AND id=ANY($2::text[]) AND NOT EXISTS(SELECT 1 FROM superseded_measurement_evidence s WHERE s.evidence_id=evidence_records.id)',[projectId,review.records.evidence.map(e=>e.recordId)])).rows;
 const lineage=selection||await currentRecordSources(client,projectId,review.records.evidence.map(e=>e.recordId));
 for(const record of sourceRecords)record.sourceFingerprint=lineage.checks.find(c=>c.id===record.id)?.sourceFingerprint||null;
 const structureCurrent=!review.source_snapshot.proposal.hypotheses.some(h=>h.evidence?.some(e=>e.kind==='project-structure'))||!!await researchProposalSources(client,projectId,review.job_id,review.source_snapshot.proposal);
 const sourceChecks=!structureCurrent?null:selection?selection.available?selection.checks:null:await researchProposalSources(client,projectId,review.job_id,review.source_snapshot.proposal);
 const documentIds=selection?selection.documentIds:[...new Set(review.source_snapshot.proposal.hypotheses.flatMap(h=>h.evidence.map(e=>e.documentId)).filter(Boolean))];
 const sourceAnnotations=(await client.query('SELECT document_id,COUNT(*)::int AS version_count FROM literature_experiment_reviews WHERE project_id=$1 AND document_id=ANY($2::text[]) GROUP BY document_id ORDER BY document_id',[projectId,documentIds])).rows;
 const sourceCutoffViolated=brief?.status==='approved'&&sourceRecords.some(e=>!selection?.records.find(r=>r.id===e.id)?.internal_result&&new Date(e.available_to_system_at)>new Date(brief.information_cutoff));
 const sourcesAvailable=lineage.available&&!!sourceChecks&&sourceRecords.length===new Set(review.records.evidence.map(e=>e.recordId)).size&&sourceRecords.length>0&&!sourceCutoffViolated;
 const selected=await bindHypothesisDefinitionVersions(client,projectId,hypotheses.filter(h=>input.hypothesisIds.includes(h.id)).sort((a,b)=>a.id.localeCompare(b.id)));
 const bound={project:p,brief,intake,stageGoal:progress?.stageQuestion||(intake?intake.fields?.question?.value:brief?.objective)||'明确研究问题、测量基线与可核查的证据。',researchStatus:progress?.status||'planning',reviewId:review.id,hypotheses:selected,sourceRecords:sourceRecords.sort((a,b)=>a.id.localeCompare(b.id)),sourcesAvailable,sourceCutoffViolated,sourceAnnotations};
 const constraints=[...(p.constraints||[]),...(brief?.exclusions||[]),intake?.fields?.constraints?.value].filter(v=>typeof v==='string'&&v.trim());
 const safetyBoundaries=[...(p.safety_constraints||[]),...(brief?.safety_boundaries||[])].filter(v=>typeof v==='string'&&v.trim());
 return {...bound,hash:experimentHash({...bound,researchStatus:['stopped','blocked'].includes(bound.researchStatus)?bound.researchStatus:'active-planning'}),availableHypotheses:hypotheses,sourceChecks:sourceChecks||[],constraints,safetyBoundaries,resourceNotes:[p.budget_notes,brief?.budget_notes].filter(v=>typeof v==='string'&&v.trim()),projectStopConditions:p.stop_conditions||[]};
}
function readiness(input,c){const r=experimentReadiness(input,c),findings=[...r.findings];if(['stopped','blocked'].includes(c.researchStatus))findings.push({code:'RESEARCH_STOPPED',field:'researchStatus'});return {...r,status:findings.length?'incomplete':'passed',findings};}
function bindRequest(input){if(!input||JSON.stringify(input).length>70000||!scanForSensitiveData(input).safe||!Number.isInteger(input.expectedVersion)||typeof input.contextHash!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(input.requestId||''))throw new Error('Invalid experiment revision binding');}

export async function createWorkspaceExperimentDraftWithClient(client,review){
 const existing=(await client.query('SELECT id FROM research_experiment_plans WHERE review_id=$1',[review.id])).rows[0];if(existing)return existing.id;
 const mode=(await client.query('SELECT research_mode FROM research_briefs WHERE project_id=$1',[review.project_id])).rows[0]?.research_mode||'undetermined';
 const input=experimentDraftFromReview(review,mode),c=await context(client,review.project_id,review,input),planId=id('EPLAN');
 await client.query('INSERT INTO research_experiment_plans(id,project_id,review_id) VALUES($1,$2,$3)',[planId,review.project_id,review.id]);
 await client.query('INSERT INTO research_experiment_plan_versions(id,plan_id,version,input,input_hash,source_context,readiness,actor,reason,request_id,request_hash) VALUES($1,$2,1,$3,$4,$5,$6,$7,$8,$9,$10)',[id('EPV'),planId,input,experimentHash(input),c,readiness(input,c),'automation','由已审阅假设与保留的候选方案整理；未知输入保持为空。',`initial-${review.id}`,experimentHash({reviewId:review.id,input})]);
 return planId;
}

export async function getWorkspaceExperimentPlan(projectId,reviewId){
 const review=await reviewRow({query},projectId,reviewId),plan=(await query('SELECT * FROM research_experiment_plans WHERE project_id=$1 AND review_id=$2',[projectId,reviewId])).rows[0];
 if(!plan)return {pending:true,reviewId};
 const versions=(await query('SELECT * FROM research_experiment_plan_versions WHERE plan_id=$1 ORDER BY version DESC LIMIT 30',[plan.id])).rows,latest=versions[0];
 const c=await context({query},projectId,review,latest.input),approval=(await query('SELECT id,version_id,records,created_at FROM research_experiment_approvals WHERE version_id=$1',[latest.id])).rows[0]||null;
 return {planId:plan.id,reviewId,version:latest.version,versionId:latest.id,input:latest.input,context:c,contextHash:latest.source_context.hash,requiresReview:c.hash!==latest.source_context.hash,readiness:readiness(latest.input,c),approval,editable:c.project.status==='active'&&c.project.program_status==='active'&&c.project.mode!=='public-sandbox',versions:versions.map(v=>({version:v.version,id:v.id,reason:v.reason,actor:v.actor,createdAt:v.created_at}))};
}
export async function currentWorkspaceDraftSummary(client,projectId){
 const row=(await client.query(`SELECT p.review_id,v.* FROM research_experiment_plans p JOIN LATERAL(SELECT * FROM research_experiment_plan_versions WHERE plan_id=p.id ORDER BY version DESC LIMIT 1) v ON TRUE LEFT JOIN research_experiment_approvals a ON a.version_id=v.id WHERE p.project_id=$1 AND a.id IS NULL ORDER BY v.created_at DESC LIMIT 1`,[projectId])).rows[0];if(!row)return null;
 const review=await reviewRow(client,projectId,row.review_id),c=await context(client,projectId,review,row.input),checked=readiness(row.input,c);
 return {reviewId:row.review_id,version:row.version,objective:row.input.objective,status:c.hash!==row.source_context.hash?'needs-review':checked.status,contextHash:c.hash,sourceIds:[...row.input.hypothesisIds.map(id=>`hypothesis:${id}`),...review.records.evidence.map(e=>`evidence:${e.recordId}`)]};
}
export async function workspaceExperimentSourceChanges(client,projectId,versionIds){
 const changed=new Map();
 for(const versionId of [...new Set(versionIds)])changed.set(versionId,(await workspaceExperimentMaterialState(client,projectId,versionId)).changed);
 return changed;
}
const materialContextHash=experimentMaterialHash;
export async function workspaceExperimentMaterialChanged(client,projectId,versionId){
 return (await workspaceExperimentMaterialState(client,projectId,versionId)).changed;
}
export async function workspaceExperimentMaterialState(client,projectId,versionId,{includeContext=false}={}){
 const row=(await client.query('SELECT a.records,v.input,v.source_context,p.review_id FROM research_experiment_approvals a JOIN research_experiment_plan_versions v ON v.id=a.version_id JOIN research_experiment_plans p ON p.id=a.plan_id WHERE a.project_id=$1 AND a.version_id=$2',[projectId,versionId])).rows[0];if(!row)return {changed:true,hash:null};
 const review=await reviewRow(client,projectId,row.review_id),c=await context(client,projectId,review,row.input,{excludeApprovalVersionId:versionId}),hash=materialContextHash(c);
 const supplemental=(await client.query('SELECT * FROM research_experiment_source_reviews WHERE project_id=$1 AND version_id=$2',[projectId,versionId])).rows[0];
 const original={...row.source_context,hypotheses:await bindHypothesisDefinitionVersions(client,projectId,row.source_context.hypotheses)};
 const previous=supplemental?.source_context||original,changes=experimentMaterialChanges(previous,c),changed=!c.sourcesAvailable||hash!==materialContextHash(previous);
 return {changed,hash,changes,sourcesAvailable:c.sourcesAvailable,sourceReview:supplemental?{id:supplemental.id,createdAt:supplemental.created_at,reason:supplemental.reason,current:!changed}:null,...(includeContext?{context:c,original,records:row.records}: {})};
}

export async function saveWorkspaceExperimentDraft(projectId,reviewId,payload){
 bindRequest(payload);const input=validateExperimentDraft(payload.input);
 await withTransaction(async client=>{
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`research-progress:${projectId}`]);await active(client,projectId);
  const review=await reviewRow(client,projectId,reviewId),plan=(await client.query('SELECT id FROM research_experiment_plans WHERE project_id=$1 AND review_id=$2 FOR UPDATE',[projectId,reviewId])).rows[0];if(!plan)throw new Error('实验草稿尚未准备完成。');
  const previous=(await client.query('SELECT request_hash FROM research_experiment_plan_versions WHERE plan_id=$1 AND request_id=$2',[plan.id,payload.requestId])).rows[0];if(previous){if(previous.request_hash!==experimentHash(payload))throw new Error('相同保存请求不能修改内容。');return;}
  const latest=(await client.query('SELECT * FROM research_experiment_plan_versions WHERE plan_id=$1 ORDER BY version DESC LIMIT 1',[plan.id])).rows[0];
  if(latest.version!==payload.expectedVersion)throw new Error('实验草稿已有新版本，请保留修改并重新核对。');
  const c=await context(client,projectId,review,input);
  // Changing selected hypotheses is an explicit edit; compare the old selection
  // against its saved context separately from the new version's context.
  const oldContext=await context(client,projectId,review,latest.input);
  if(payload.contextHash!==oldContext.hash||latest.source_context.hash!==oldContext.hash&&payload.acknowledgeContextChange!==true)throw new Error('目标、假设或来源已变化，请明确核对当前依据后再保存。');
  if(!c.sourcesAvailable)throw new Error('文献来源已失效，请先重新核查假设依据。');
  if(experimentHash(input)===latest.input_hash&&c.hash===latest.source_context.hash)return;
  const reason=typeof payload.reason==='string'&&payload.reason.trim()?payload.reason.trim().slice(0,1200):'研究人员调整实验草稿。';
  await client.query('INSERT INTO research_experiment_plan_versions(id,plan_id,version,input,input_hash,source_context,readiness,actor,reason,request_id,request_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',[id('EPV'),plan.id,latest.version+1,input,experimentHash(input),c,readiness(input,c),'researcher',reason,payload.requestId,experimentHash(payload)]);
 });
 return getWorkspaceExperimentPlan(projectId,reviewId);
}

export async function approveWorkspaceExperimentPlan(projectId,reviewId,payload){
 bindRequest(payload);if(payload.researcherConfirmed!==true||typeof payload.reason!=='string'||!payload.reason.trim()||payload.reason.length>1200)throw new Error('请明确确认本版试验组、重复次数、测量与停止条件，并填写审批说明。');
 return withTransaction(async client=>{
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`research-progress:${projectId}`]);await active(client,projectId);
  const review=await reviewRow(client,projectId,reviewId),plan=(await client.query('SELECT id FROM research_experiment_plans WHERE project_id=$1 AND review_id=$2 FOR UPDATE',[projectId,reviewId])).rows[0];if(!plan)throw new Error('实验草稿尚未准备完成。');
  const replay=(await client.query('SELECT * FROM research_experiment_approvals WHERE project_id=$1 AND request_id=$2',[projectId,payload.requestId])).rows[0];if(replay){if(replay.plan_id!==plan.id||replay.request_hash!==experimentHash(payload))throw new Error('相同审批请求不能修改内容。');return replay;}
  const latest=(await client.query('SELECT * FROM research_experiment_plan_versions WHERE plan_id=$1 ORDER BY version DESC LIMIT 1',[plan.id])).rows[0];
  if(latest.version!==payload.expectedVersion||latest.id!==payload.versionId)throw new Error('实验草稿已有新版本，请审批当前版本。');
  const approved=(await client.query('SELECT * FROM research_experiment_approvals WHERE version_id=$1',[latest.id])).rows[0];if(approved){if(approved.reason!==payload.reason.trim())throw new Error('该版本已经批准；审批说明不能被覆盖。');return approved;}
  const c=await context(client,projectId,review,latest.input),checked=readiness(latest.input,c);
  if(c.hash!==payload.contextHash||c.hash!==latest.source_context.hash)throw new Error('审批期间研究依据已变化，请重新核对实验草稿。');
  if(checked.status!=='passed')throw Object.assign(new Error('实验方案尚有待明确的输入，暂不能批准。'),{code:'EXPERIMENT_DESIGN_INCOMPLETE',details:checked});
  const {objective,researchMode,hypothesisIds,...experiment}=latest.input;
  const hypotheses=hypothesisIds.map(key=>c.hypotheses.find(h=>h.id===key));
  const proposal=buildProjectExperimentProposal({projectId,reviewId,hypotheses:hypotheses.map(h=>({id:h.id,version:h.version,statement:h.statement})),sourceRecordIds:c.sourceRecords.map(e=>e.id),objective,researchMode,experiment});
  const records=await commitWorkspaceExperimentsWithClient(client,projectId,{planId:plan.id,versionId:latest.id,proposal});
  return (await client.query('INSERT INTO research_experiment_approvals(id,project_id,plan_id,version_id,proposal,records,reason,request_id,request_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *',[id('EAPP'),projectId,plan.id,latest.id,proposal,records,payload.reason.trim(),payload.requestId,experimentHash(payload)])).rows[0];
 });
}

export function startWorkspaceExperimentDraftLoop(){let stopped=false,busy=false;const tick=async()=>{if(stopped||busy)return;busy=true;try{
 const rows=(await query("SELECT r.id,r.project_id FROM research_proposal_reviews r JOIN projects p ON p.id=r.project_id JOIN research_programs g ON g.id=p.program_id LEFT JOIN research_experiment_plans e ON e.review_id=r.id WHERE e.id IS NULL AND p.status='active' AND p.mode<>'public-sandbox' AND g.status='active' ORDER BY r.created_at LIMIT 4")).rows;
 for(const row of rows){if(stopped)break;await withTransaction(async client=>{await active(client,row.project_id);const review=await reviewRow(client,row.project_id,row.id);await createWorkspaceExperimentDraftWithClient(client,review);});}
 }catch(e){console.error('Experiment draft preparation deferred:',e.code||e.name);}finally{busy=false;}};const timer=setInterval(tick,5000);timer.unref();void tick();return()=>{stopped=true;clearInterval(timer);};}
