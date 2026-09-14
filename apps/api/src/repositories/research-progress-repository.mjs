import crypto from 'node:crypto';
import {query,withTransaction} from './database.mjs';
import {scanForSensitiveData} from '@auto-r/agent';
import {RESEARCH_PROGRESS_CONTRACT,progressHash,validateResearchProgress,presentResearchProgress,researchProgressSourceIds} from '../services/research-progress-policy.mjs';
import {deriveResearchProgress,manualProgressOverrides,mergeAutomaticProgress,researchProgressInputHash} from '../services/research-progress-automation.mjs';
import {getResearchLiteratureContext} from './research-literature-repository.mjs';
import {currentResearchProposal,researchProposalSources} from './research-proposal-repository.mjs';
import {workspaceExperimentSourceChanges,currentWorkspaceDraftSummary} from './workspace-experiment-repository.mjs';
import {currentProjectBatchReports} from './experiment-batch-repository.mjs';
import {currentResearchActionInput} from '../services/research-action-policy.mjs';
import {currentResearchDecision} from './research-decision-repository.mjs';
import {evaluateResearchOutcome,captureResearchOutcome} from '../services/research-outcome-evaluation-policy.mjs';
import {getResearchAcceptance} from './research-acceptance-repository.mjs';
import {computationPlanningEvidence,validateComputationActionResult} from '../services/research-computation-action.mjs';
import {computationHash} from '../services/research-computation-policy.mjs';
import {hypothesisRelationDependencies} from './hypothesis-relation-dependencies.mjs';
import {currentRecordSources} from './current-record-sources.mjs';
export {getResearchAcceptance} from './research-acceptance-repository.mjs';
async function context(client,projectId,writable=false,sourceIds=[],planningState=null){
  const p=(await client.query('SELECT p.id,p.name,p.status,p.mode,g.status AS program_status FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1',[projectId])).rows[0];
  if(!p)throw new Error('Project not found');if(writable&&(p.status!=='active'||p.program_status!=='active'||p.mode==='public-sandbox'))throw new Error('Select an active research project');
  const selected=kind=>sourceIds.filter(id=>id.startsWith(kind+':')).map(id=>id.split(':')[1]).slice(0,100);
  const intake=await client.query('SELECT version,fields FROM research_project_intakes WHERE project_id=$1',[projectId]);
  const canonical=await client.query('SELECT id,current_version,objective,scope,exclusions,success_criteria,research_mode FROM research_briefs WHERE project_id=$1',[projectId]);
  const evidence=await client.query('SELECT id,to_jsonb(e) AS record FROM evidence_records e WHERE project_id=$1 AND NOT EXISTS(SELECT 1 FROM superseded_measurement_evidence s WHERE s.evidence_id=e.id) ORDER BY (id=ANY($2::text[])) DESC,recorded_at DESC,id LIMIT 100',[projectId,selected('evidence')]);
  const hypotheses=await client.query('SELECT id,title,statement,status,current_version FROM hypotheses WHERE project_id=$1 ORDER BY (id=ANY($2::text[])) DESC,updated_at DESC,id LIMIT 100',[projectId,selected('hypothesis')]);
  const results=await client.query('SELECT id,evidence_id,experiment_id,summary,hypothesis_outcome,recorded_at,current_version,provenance FROM current_experiment_results WHERE project_id=$1 ORDER BY (id=ANY($2::text[])) DESC,recorded_at DESC,id LIMIT 100',[projectId,selected('result')]);
  const sourceCache=new Map(),recordLineage=await currentRecordSources(client,projectId,[...evidence.rows.map(e=>e.id),...results.rows.map(r=>r.evidence_id).filter(Boolean)],{cache:sourceCache});
  const availableEvidence=new Set(recordLineage.checks.filter(c=>c.sourceAvailable).map(c=>c.id));
  const hypothesisRelations=await hypothesisRelationDependencies(client,projectId,hypotheses.rows.map(h=>h.id),{cache:sourceCache});
  const jobs=await client.query("SELECT id,result->'citations' AS citations,result->'analysisNotebook'->'facts' AS facts FROM research_chat_jobs WHERE project_id=$1 AND state='completed' AND result IS NOT NULL ORDER BY (id=ANY($2::text[])) DESC,sequence DESC LIMIT 100",[projectId,selected('citation')]);
  const counts=await client.query('SELECT (SELECT COUNT(*)::int FROM evidence_records WHERE project_id=$1) AS evidence,(SELECT COUNT(*)::int FROM hypotheses WHERE project_id=$1) AS hypotheses,(SELECT COUNT(*)::int FROM experiment_result_records WHERE project_id=$1) AS "experimentResults"',[projectId]);
  const linkedDocuments=(await client.query(`SELECT d.id,s.id AS set_id FROM literature_documents d JOIN project_literature_links l ON l.document_id=d.id
    LEFT JOIN LATERAL(SELECT e.id FROM literature_extractions e WHERE e.document_id=d.id AND e.source_sha256=d.sha256 AND e.state='completed' ORDER BY e.created_at DESC,e.id DESC LIMIT 1) e ON TRUE
    LEFT JOIN LATERAL(SELECT id FROM literature_chunk_sets WHERE extraction_id=e.id ORDER BY created_at DESC,id DESC LIMIT 1) s ON TRUE
    WHERE l.project_id=$1 AND d.lifecycle_status='active'`,[projectId])).rows;
  const linked=new Set(linkedDocuments.map(d=>d.id));
  const sourceOptions=[...evidence.rows.filter(e=>availableEvidence.has(e.id)).map(e=>({id:`evidence:${e.id}`,kind:'evidence',recordId:e.id,basis:e.record.provenance?.recordContract==='measurement-result-v1'&&!e.record.provenance.measurementChecks?.some(c=>c.usable)?'unreviewed':e.record.evidence_basis==='observed'?'observed':e.record.source_type==='literature'?'literature':'unreviewed',label:e.record.title||e.record.summary||e.id,...(({sourceFingerprint,verification,documentId})=>({sourceFingerprint,sourceVerification:verification,documentId}))(recordLineage.checks.find(c=>c.id===e.id))})),...hypotheses.rows.filter(h=>h.status!=='retired').map(h=>({id:`hypothesis:${h.id}`,kind:'formal-hypothesis',recordId:h.id,basis:'hypothesis',label:h.title,version:h.current_version})),...results.rows.filter(r=>!r.evidence_id||availableEvidence.has(r.evidence_id)).map(r=>({id:`result:${r.id}${r.provenance.recordContract==='measurement-result-v1'?`:v${r.current_version}`:''}`,kind:'experiment-result',recordId:r.id,version:r.current_version,basis:r.provenance.recordContract==='measurement-result-v1'&&!r.provenance.measurementAnalysis?.checks?.some(c=>c.usable)?'unreviewed':'observed',label:r.summary,experimentId:r.experiment_id,analysis:r.provenance.measurementAnalysis||null,recordingMode:r.provenance.recordingMode||null}))];
  for(const job of jobs.rows)for(const c of job.citations||[]){
    if(!linked.has(c.documentId))continue;
    const fact=(job.facts||[]).find(f=>f.sourceId===c.id&&f.quote&&c.text?.includes(f.quote));if(!fact)continue;
    const checked=await researchProposalSources(client,projectId,job.id,{hypotheses:[{evidence:[{...c,sourceId:c.id,quote:fact.quote,pages:fact.pages||c.pages||[c.pageNumber]}]}]},{cache:sourceCache});
    if(!checked)continue;
    sourceOptions.push({...checked[0],id:`citation:${job.id}:${c.id}`});
  }
  const formal=canonical.rows[0];
  const fallback=formal?Object.fromEntries(Object.entries({question:formal.objective,objects:formal.scope.join('\n'),constraints:formal.exclusions.join('\n'),successCriteria:formal.success_criteria.join('\n')}).map(([key,value])=>[key,{value,basis:'research-brief'}])):{};
  const brief={version:intake.rows[0]?.version||0,formalVersion:formal?.current_version||0,fields:intake.rows[0]?.fields||fallback};
  const literatureEntries=await getResearchLiteratureContext(client,projectId,[brief.fields.question?.value,brief.fields.objects?.value].filter(Boolean).join('\n'),sourceIds);
  sourceOptions.push(...literatureEntries.sources);
  const candidateProposal=await currentResearchProposal(client,projectId,brief);
  if(candidateProposal)sourceOptions.push(...candidateProposal.sources);
  for(const source of sourceOptions)if(source.basis==='literature'&&source.documentId)source.currentSetId=linkedDocuments.find(d=>d.id===source.documentId)?.set_id||null;
  const researchProposal=candidateProposal?.proposal.planGoal===planningState?.stageQuestion?candidateProposal:null;
  const actionResults=(await client.query("SELECT id,input_hash,input->>'stageQuestion' AS stage_question,result,updated_at FROM research_action_runs WHERE project_id=$1 AND state='completed' ORDER BY updated_at DESC LIMIT 20",[projectId])).rows;
  const batchReports=await currentProjectBatchReports(client,projectId);
  const experimentDraft=await currentWorkspaceDraftSummary(client,projectId);
  const pendingExperiments=(await client.query("SELECT e->>'id' AS id,e->>'hypothesisId' AS hypothesis_id,e->'protocol'->>'proposalHash' AS proposal_hash,e->'protocol'->>'proposalCandidateVersionId' AS version_id,e->'protocol'->'hypothesisBindings' AS hypothesis_bindings,COUNT(*) OVER()::int AS total FROM research_workspaces w CROSS JOIN LATERAL jsonb_array_elements(w.experiments) e WHERE w.project_id=$1 AND e->>'status'='awaiting-result' ORDER BY e->>'approvedAt' DESC,e->>'id' LIMIT 100",[projectId])).rows.map(e=>({...e,requiresReview:(e.hypothesis_bindings||[]).some(b=>!hypotheses.rows.some(h=>h.id===b.id&&h.current_version===b.version&&h.status!=='retired'))}));
  if(pendingExperiments.length){const changed=await workspaceExperimentSourceChanges(client,projectId,pendingExperiments.map(e=>e.version_id).filter(Boolean));for(const e of pendingExperiments)if(changed.has(e.version_id))e.requiresReview=changed.get(e.version_id);else if(e.version_id?.startsWith('EPV-'))e.requiresReview=true;}
  for(const source of sourceOptions.filter(s=>s.kind==='formal-hypothesis')){
    const h=hypotheses.rows.find(h=>h.id===source.recordId);
    source.statement=h.statement;source.status=h.status;
    Object.assign(source,hypothesisRelations.get(h.id));
  }
  const researchDecision=await currentResearchDecision(client,projectId,{brief,sourceOptions,pendingExperiments},planningState);
  for(const source of researchDecision?.sources||[])if(!sourceOptions.some(s=>s.id===source.id)){source.currentSetId=linkedDocuments.find(d=>d.id===source.documentId)?.set_id||source.currentSetId||null;sourceOptions.push(source);}
  const contextHash=progressHash({briefVersion:brief.version,formalBrief:formal||null,fields:brief.fields,counts:counts.rows[0],evidence:evidence.rows.map(e=>e.id).sort(),hypotheses:hypotheses.rows.map(h=>[h.id,h.current_version,h.status]).sort(),results:results.rows.map(r=>r.id).sort(),...(pendingExperiments.length?{pendingExperiments}:{}),sources:[...sourceOptions].sort((a,b)=>a.id.localeCompare(b.id))});
  return {project:p,brief,contextHash,sourceOptions,unavailableEvidenceSources:recordLineage.checks.filter(c=>!c.sourceAvailable).map(({id,label,reason})=>({id:`evidence:${id}`,label,reason})),formalRecords:counts.rows[0],actionResults,researchProposal,researchDecision,pendingExperiments,batchReports,experimentDraft,literatureEntries:{totalCandidates:literatureEntries.totalCandidates,included:literatureEntries.sources.length,omitted:literatureEntries.omitted,scope:literatureEntries.scope}};
}
export async function getResearchProgress(projectId){
 const versions=(await query('SELECT * FROM research_progress_versions WHERE project_id=$1 ORDER BY version DESC LIMIT 2',[projectId])).rows,row=versions[0];
 const c=await context({query},projectId,false,researchProgressSourceIds(row?.state),row?.state),pending=(await query('SELECT failures FROM research_progress_refresh_queue WHERE project_id=$1',[projectId])).rows[0];
 const result=presentResearchProgress(row,c);result.automation.pending=!!pending;result.automation.retrying=!!pending?.failures;result.automation.canExecute=!!currentResearchActionInput(result);
 const before=versions[1]?.automation?.outcomeSnapshot,after=row?.automation?.outcomeSnapshot;
 result.acceptance=await getResearchAcceptance(projectId);
 const review=result.acceptance.review;
 const researcherBaseline=review&&!review.stale?{reviewId:review.id,decision:review.decision,...review.baseline}:null;
 result.outcomeEvaluation=before&&after?evaluateResearchOutcome(before,after,{researcherBaseline}):null;
 result.outcomeComparisonStatus=before&&after?'available':'historical-snapshot-unavailable';
 return result;
}
export async function verifyCurrentComputationSources(projectId,references,client=null){
 if(references==null||Array.isArray(references)&&!references.length)return;
 if(!Array.isArray(references))throw Object.assign(new Error('计算上下文无效，请重新读取。'),{code:'PROJECT_COMPUTATION_CHANGED'});
 if(!client)return withTransaction(c=>verifyCurrentComputationSources(projectId,references,c));
 try{
  if(!Array.isArray(references)||references.length>2||new Set(references.map(r=>r.actionId)).size!==references.length)throw new Error('Invalid computation scope');
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`research-progress:${projectId}`]);
  await client.query('SELECT id FROM hypotheses WHERE project_id=$1 FOR SHARE',[projectId]);
  await client.query('SELECT id FROM evidence_records WHERE project_id=$1 FOR SHARE',[projectId]);
  await client.query('SELECT document_id FROM project_literature_links WHERE project_id=$1 FOR SHARE',[projectId]);
  const state=(await client.query('SELECT state FROM research_progress_versions WHERE project_id=$1 ORDER BY version DESC LIMIT 1',[projectId])).rows[0]?.state;
  if(!state)throw new Error('Computation plan unavailable');
  const current=await context(client,projectId,false,researchProgressSourceIds(state),state);
  if(current.project.status!=='active'||current.project.program_status!=='active')throw new Error('Project is inactive');
  const rows=(await client.query("SELECT id,input,result FROM research_action_runs WHERE project_id=$1 AND id=ANY($2::text[]) AND kind='compute' AND state='completed' FOR SHARE",[projectId,references.map(r=>r.actionId)])).rows;
  for(const ref of references){const row=rows.find(r=>r.id===ref.actionId);if(!row||row.result?.sourceContextHash!==current.contextHash||row.input.stageQuestion!==state.stageQuestion)throw new Error('Computation source changed');validateComputationActionResult(row.input,row.result);if(computationHash(computationPlanningEvidence(row))!==computationHash(ref))throw new Error('Computation context changed');}
 }catch(cause){throw Object.assign(new Error('计算结果或输入来源已变化，请重新读取当前计算记录。'),{code:'PROJECT_COMPUTATION_CHANGED',cause});}
}
export async function getResearchProgressHistory(projectId){await context({query},projectId);return {versions:(await query('SELECT version,contract_version,context_hash,state,change_reason,actor,created_at FROM research_progress_versions WHERE project_id=$1 ORDER BY version DESC LIMIT 50',[projectId])).rows};}
export async function saveResearchProgress(projectId,input){
  if(JSON.stringify(input||{}).length>120000||!scanForSensitiveData(input).safe)throw new Error('Research-state input is too large or contains credentials');
  if(!input||!Number.isInteger(input.expectedVersion)||input.expectedVersion<0||typeof input.contextHash!=='string'||typeof input.requestId!=='string'||!/^[a-zA-Z0-9_-]{8,100}$/.test(input.requestId)||typeof input.reason!=='string'||!input.reason.trim()||input.reason.length>1000)throw new Error('Invalid research-state revision');
  return withTransaction(async client=>{
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`research-progress:${projectId}`]);
    const c=await context(client,projectId,true,researchProgressSourceIds(input.state),input.state),requestHash=progressHash(input);
    const previous=(await client.query('SELECT * FROM research_progress_versions WHERE project_id=$1 AND request_id=$2',[projectId,input.requestId])).rows[0];
    if(previous){if(previous.request_hash!==requestHash)throw new Error('Revision request key already used for different content');return presentResearchProgress(previous,c);}
    const current=(await client.query('SELECT * FROM research_progress_versions WHERE project_id=$1 ORDER BY version DESC LIMIT 1',[projectId])).rows[0];
    if((current?.version||0)!==input.expectedVersion)throw new Error('Research state changed; reload before saving');
    if(c.contextHash!==input.contextHash)throw new Error('Brief or scientific records changed; review current context before saving');
    const state=validateResearchProgress(input.state,c.sourceOptions);
    const automation={...current?.automation,overrides:manualProgressOverrides(current,state)};
    const corrected={state,automation};
    automation.proposal=validateResearchProgress(deriveResearchProgress(c,corrected),c.sourceOptions);
    automation.contextHash=c.contextHash;
    automation.inputHash=researchProgressInputHash(c,corrected);
    automation.updatedAt=new Date().toISOString();
    automation.trigger='researcher-correction';
    automation.outcomeSnapshot=captureResearchOutcome(state,c);
    const row=(await client.query('INSERT INTO research_progress_versions(project_id,version,contract_version,context_hash,state,change_reason,actor,request_id,request_hash,automation) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *',[projectId,input.expectedVersion+1,RESEARCH_PROGRESS_CONTRACT,c.contextHash,state,input.reason.trim(),'researcher',input.requestId,requestHash,automation])).rows[0];
    return presentResearchProgress(row,c);
  });
}

export async function refreshNextResearchProgress(){
  return withTransaction(async client=>{
    const next=(await client.query('SELECT project_id FROM research_progress_refresh_queue WHERE retry_at<=NOW() ORDER BY requested_at,project_id LIMIT 1')).rows[0];
    if(!next)return false;
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`research-progress:${next.project_id}`]);
    const pending=(await client.query('SELECT * FROM research_progress_refresh_queue WHERE project_id=$1 AND retry_at<=NOW() FOR UPDATE SKIP LOCKED',[next.project_id])).rows[0];
    if(!pending)return true;
    await client.query('SAVEPOINT progress_refresh');
    try{
    const projectId=pending.project_id;
    const active=(await client.query("SELECT p.id FROM projects p JOIN research_programs g ON g.id=p.program_id WHERE p.id=$1 AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox'",[projectId])).rows.length;
    if(active){
      const current=(await client.query('SELECT * FROM research_progress_versions WHERE project_id=$1 ORDER BY version DESC LIMIT 1',[projectId])).rows[0];
      const c=await context(client,projectId,true,researchProgressSourceIds(current?.state),current?.state);
      const inputHash=researchProgressInputHash(c,current);
      if(current?.automation?.inputHash!==inputHash){
        const proposal=validateResearchProgress(deriveResearchProgress(c,current),c.sourceOptions);
        const {state,overrides}=mergeAutomaticProgress(current,proposal);
        const automation={contextHash:c.contextHash,inputHash,proposal,overrides,trigger:pending.reason,updatedAt:new Date().toISOString(),outcomeSnapshot:captureResearchOutcome(state,c)};
        const requestId=`auto-${crypto.randomUUID()}`;
        // Preserve stale human references visibly; only the new automatic proposal is validated.
        await client.query('INSERT INTO research_progress_versions(project_id,version,contract_version,context_hash,state,change_reason,actor,request_id,request_hash,automation) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[projectId,(current?.version||0)+1,RESEARCH_PROGRESS_CONTRACT,current&&overrides.length?current.context_hash:c.contextHash,state,`自动整理研究进展：${pending.reason}`,'automation',requestId,progressHash(automation),automation]);
      }
    }
    await client.query('DELETE FROM research_progress_refresh_queue WHERE project_id=$1',[projectId]);
    }catch(error){
      await client.query('ROLLBACK TO SAVEPOINT progress_refresh');
      await client.query("UPDATE research_progress_refresh_queue SET failures=failures+1,retry_at=NOW()+INTERVAL '30 seconds',last_error=$2 WHERE project_id=$1",[pending.project_id,error.code||'PROGRESS_REFRESH_FAILED']);
    }
    return true;
  });
}
