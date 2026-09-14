import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {mkdtemp,rm,rename} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {experimentDesignFixture} from './helpers/experiment-design-fixture.mjs';
import {measurementResultFixture} from './helpers/measurement-result-fixture.mjs';
import {researchProposalFixture} from './helpers/research-proposal-fixture.mjs';
test('existing project observations drive a new experiment cycle without papers or a chat candidate',{skip:process.env.RUN_CHAT_DATABASE_TESTS!=='1',timeout:90000},async t=>{
 const name=`auto_r_record_driven_${Date.now()}`,server=process.env.TEST_DATABASE_SERVER_URL||'postgresql://auto_r:auto_r_local@127.0.0.1:54329/postgres',admin=new pg.Pool({connectionString:server});await admin.query(`CREATE DATABASE ${name}`);const url=new URL(server);url.pathname=`/${name}`;process.env.DATABASE_URL=url.href;
 const temp=await mkdtemp(path.join(os.tmpdir(),'auto-r-record-driven-'));process.env.AUTO_R_UPLOADS_ROOT=temp;
 const db=await import('../apps/api/src/repositories/database.mjs');t.after(async()=>{await db.closeDatabase();try{assert.notEqual((await admin.query('SELECT current_database() AS name')).rows[0].name,name);await admin.query(`DROP DATABASE ${name}`);}finally{await admin.end();await rm(temp,{recursive:true,force:true});}});
 const repository=await import('../apps/api/src/repositories/research-state-repository.mjs');await repository.initializeResearchRepository();const research=await import('../apps/api/src/services/research-service.mjs');
 const p=(await research.createResearchProject({name:'Data-only research fixture'})).project,other=(await research.createResearchProject({name:'Unrelated data fixture'})).project;
 for(const i of [1,2])await research.addProjectHypothesis(p.id,{title:`Explanation ${i}`,statement:`Testable explanation ${i} with a stated observation boundary.`,status:'active',confidence:null,changeReason:'Researcher supplied an existing testable explanation.'});
 await research.addProjectEvidence(p.id,{type:'observation',title:'Existing laboratory observation',summary:'A researcher-supplied observation for this synthetic software fixture.',sourceType:'instrument',sourceTitle:'Existing laboratory record',sourceLocator:'Notebook record A',evidenceBasis:'observed',confidence:null,observedAt:'2026-08-01T00:00:00Z',availableToSystemAt:'2026-08-01T00:00:00Z',provenance:{researcherConfirmed:true}});
 const selections=await import('../apps/api/src/repositories/research-record-selection-repository.mjs'),designs=await import('../apps/api/src/repositories/workspace-experiment-repository.mjs'),progress=await import('../apps/api/src/repositories/research-progress-repository.mjs');
 const drain=async()=>{for(let i=0;i<30;i++)if(!await progress.refreshNextResearchProgress())return;assert.fail('Progress did not settle');};await drain();
 assert.equal((await progress.getResearchProgress(p.id)).state.nextAction.kind,'analyze-data');
 let selection=await selections.getResearchRecordSelection(p.id);const hypothesisIds=selection.hypotheses.map(h=>h.id),evidenceIds=selection.evidence.map(e=>e.id),payload={hypothesisIds,evidenceIds,objective:'Compare the existing explanations using a controlled experiment.',contextHash:selection.contextHash,requestId:'select-existing-records-001'};
 await assert.rejects(selections.prepareRecordDrivenPlan(other.id,payload),/变化|当前项目/);
 const chosen=await selections.prepareRecordDrivenPlan(p.id,payload),again=await selections.prepareRecordDrivenPlan(p.id,payload);assert.equal(chosen.selectionId,again.selectionId);
 const stored=(await db.query('SELECT origin,job_id FROM research_proposal_reviews WHERE id=$1',[chosen.selectionId])).rows[0];assert.equal(stored.origin,'record-selection');assert.equal(stored.job_id,null);
 await assert.rejects(repository.deleteEvidence(p.id,evidenceIds[0]),/cannot be deleted/);
 const reordered=await selections.prepareRecordDrivenPlan(p.id,{...payload,hypothesisIds:[...hypothesisIds].reverse(),requestId:'same-records-new-request'});assert.equal(reordered.selectionId,chosen.selectionId);
 assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM research_chat_jobs WHERE project_id=$1',[p.id])).rows[0].n,0);assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM project_literature_links WHERE project_id=$1',[p.id])).rows[0].n,0);
 await drain();let plan=await designs.getWorkspaceExperimentPlan(p.id,chosen.selectionId);assert.equal(plan.requiresReview,false);assert.equal(plan.context.sourcesAvailable,true);assert.equal(plan.readiness.status,'incomplete');assert.equal((await progress.getResearchProgress(p.id)).state.nextAction.kind,'propose-experiment');
 const input={objective:payload.objective,researchMode:'mechanism',hypothesisIds,...experimentDesignFixture(hypothesisIds)};plan=await designs.saveWorkspaceExperimentDraft(p.id,chosen.selectionId,{expectedVersion:plan.version,contextHash:plan.context.hash,requestId:'complete-record-plan-001',input});
 const approved=await designs.approveWorkspaceExperimentPlan(p.id,chosen.selectionId,{expectedVersion:plan.version,versionId:plan.versionId,contextHash:plan.context.hash,requestId:'approve-record-plan-001',researcherConfirmed:true,reason:'Reviewed the exact data-driven experiment groups.'});assert.equal(approved.records.total,4);
 let state=await repository.loadState(p.id);assert.equal(state.hypotheses.length,2);assert.equal(state.evidence.length,1);assert.equal(state.experiments.length,4);
 const raw=await (await import('../apps/api/src/services/experiment-raw-files.mjs')).uploadExperimentRawFile(p.id,'own-observation.csv',Buffer.from('sample,value\nS1,1\n'));
 const measurements=await import('../apps/api/src/repositories/measurement-result-repository.mjs'),experiment=state.experiments[0];let c=await measurements.getMeasurementResult(p.id,experiment.id),data=measurementResultFixture(experiment.protocol,raw);data.metrics[0].value=1;
 // Submit fully populated requests directly to the production persistence path:
 // UI disabling alone must never be the only barrier to simulated observations.
 const beforeRejected=await repository.loadState(p.id);
 for(const origin of ['simulation','literature','unconfirmed']){
  await assert.rejects(measurements.saveMeasurementResult(p.id,experiment.id,{expectedVersion:0,contextHash:c.contextHash,requestId:`reject-origin-${origin}`,researcherConfirmed:true,reason:'Complete synthetic boundary test with a real fixture file.',input:{...data,origin}}),/项目实测/);
  const after=await measurements.getMeasurementResult(p.id,experiment.id);
  assert.equal(after.version,0);assert.equal(after.base,null);assert.deepEqual(after.revisions,[]);
  const unchanged=await repository.loadState(p.id);
  for(const field of ['evidence','hypotheses','experiments','experimentResults'])assert.deepEqual(unchanged[field],beforeRejected[field],`${origin} changed ${field}`);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM experiment_result_revisions WHERE project_id=$1',[p.id])).rows[0].n,0);
 }
 c=await measurements.saveMeasurementResult(p.id,experiment.id,{expectedVersion:0,contextHash:c.contextHash,requestId:'own-result-001',researcherConfirmed:true,reason:'Reviewed the resulting observation.',input:data});
 assert.equal(c.sourceChanged,false,'Results generated by this approved batch do not retroactively invalidate its own source baseline');
 assert.equal(await designs.workspaceExperimentMaterialChanged({query:db.query},p.id,experiment.protocol.proposalCandidateVersionId),false);
 const originalPath=path.join(temp,'experiment-raw',(await db.query('SELECT storage_path FROM experiment_raw_files WHERE id=$1',[raw.id])).rows[0].storage_path),missingPath=originalPath+'.missing';
 const resultSources=await import('../apps/api/src/services/project-result-sources.mjs'),currentSource=await resultSources.currentProjectResultSource({query:db.query},p.id,c.base.id);
 await rename(originalPath,missingPath);
 try{
  const unavailable=await progress.getResearchProgress(p.id);assert.ok(!unavailable.context.sourceOptions.some(s=>s.recordId===c.base.id));assert.ok(unavailable.context.unavailableEvidenceSources.some(s=>s.id===`evidence:${c.revisions[0].evidence_id}`));
  const chatCheck=await import('../apps/api/src/services/research-chat-service.mjs'),storeCheck=await import('../apps/api/src/repositories/research-chat-repository.mjs');
  const checkSubmitted=await chatCheck.submitChatMessage(p.id,{message:'原始记录是否完整？',requestKey:'missing-original-check',onlineAllowed:false}),checkJob=await storeCheck.claimChatJob();assert.equal(checkJob.id,checkSubmitted.id);
  const response=await chatCheck.executeChatWorkflow(checkJob,{retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[],totalMemoryItems:0}),generate:async({context})=>{assert.equal(context.projectResultSources.length,0);assert.equal(context.projectResultCoverage.unavailableOriginalSources.length,1);return {output:{intent:'status',intentQuote:checkJob.message,retrievalScope:'none',materialScope:'none',queries:[],fileIds:[],answer:'原始文件暂不可用，记录仍保留，需要恢复后核对。',citationIds:[],projectMemoryUpdates:[],briefUpdates:[],nextBriefQuestions:[]}};}});
  assert.equal(response.citations.length,0);
  await assert.rejects(storeCheck.finishChatJob(checkJob,{...response,citations:[currentSource],projectResultContext:[currentSource]}),{code:'PROJECT_RESULT_CHANGED'});
  await storeCheck.finishChatJob(checkJob,response);
 }finally{await rename(missingPath,originalPath);}
 const brief={title:'Data-driven mission',researchMode:'mechanism',objective:payload.objective,scope:['Project observations'],exclusions:[],successCriteria:['Discriminate the stated explanations'],resourceLimits:{maxLiteratureSources:20,maxAgentSteps:40,maxToolCalls:80,maxRuntimeMinutes:60},safetyBoundaries:['Researchers perform experiments.'],approvedSources:['project-library'],requestedOutputs:['experiment-proposals'],informationCutoff:'2026-08-02T00:00:00Z',status:'approved',researcherConfirmed:true,changeReason:'Approved a bounded mission with subsequent internal experiment outputs.'};await research.saveProjectResearchBrief(p.id,brief);
 selection=await selections.getResearchRecordSelection(p.id);const resultEvidence=c.revisions[0].evidence_id,next=await selections.prepareRecordDrivenPlan(p.id,{hypothesisIds,evidenceIds:[resultEvidence],objective:'Use the newly recorded result for the next cycle.',contextHash:selection.contextHash,requestId:'next-cycle-from-result'});
 const nextPlan=await designs.getWorkspaceExperimentPlan(p.id,next.selectionId);assert.equal(nextPlan.context.sourceCutoffViolated,false,'Approved internal experiment outputs remain usable in the next cycle');assert.equal(nextPlan.context.sourcesAvailable,true);assert.equal(nextPlan.input.metrics.length,1);assert.equal(nextPlan.input.metrics[0].method,data.metrics[0].method);
 // Current structured results can drive the actual chat dispatcher and formal
 // candidate review without inventing a paper or copying the observed Evidence.
 const chat=await import('../apps/api/src/services/research-chat-service.mjs'),chatStore=await import('../apps/api/src/repositories/research-chat-repository.mjs');
 const submitted=await chat.submitChatMessage(p.id,{message:'Compare the measured result and propose competing explanations for the next cycle.',requestKey:'result-grounded-chat',onlineAllowed:false});
 await drain();const chatJob=await chatStore.claimChatJob();assert.equal(chatJob.id,submitted.id);let modelCalls=0;
 const response=await chat.executeChatWorkflow(chatJob,{retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[],totalMemoryItems:0}),searchLocal:async()=>assert.fail('No paper search for a result-only request'),generate:async({context})=>{
  modelCalls++;assert.equal(context.projectResultSources.length,1);const source=context.projectResultSources[0],proposal=researchProposalFixture();for(const h of proposal.hypotheses)h.evidence=[{sourceId:source.id,quote:source.text.slice(0,120),relationship:'context',rationale:'Synthetic result alone does not resolve competing explanations.'}];
  return {usage:{input_tokens:100,output_tokens:50},output:{intent:'analysis',intentQuote:chatJob.message,materialScope:'other',retrievalScope:'none',missingInformation:[],queries:[],fileIds:[],answer:`The recorded result leaves competing explanations open [${source.id}].`,researchProposal:proposal,researchNotes:'',projectMemoryUpdates:[],briefUpdates:[],nextBriefQuestions:[]}};
 }});
 const savedExecution=(await db.query('SELECT resume_state FROM research_chat_jobs WHERE id=$1',[chatJob.id])).rows[0].resume_state;
 assert.equal(modelCalls,1);assert.equal(response.statistics.pages,0);assert.equal(response.citations[0].kind,'project-result');await chatStore.finishChatJob(chatJob,response);await drain();
 const reviews=await import('../apps/api/src/repositories/research-proposal-review-repository.mjs'),review=await reviews.getResearchProposalReview(p.id,submitted.id);assert.equal(review.canReview,true);
 const receipt=await reviews.acceptResearchProposal(p.id,submitted.id,{proposalId:review.proposal.id,expectedVersion:review.version,contextHash:review.contextHash,requestId:'review-result-candidate',researcherConfirmed:true,reason:'Reviewed the competing explanations; the measurement alone is context.',hypotheses:review.hypotheses});
 assert.equal(receipt.records.evidence.length,1);assert.equal(receipt.records.evidence[0].recordId,resultEvidence);state=await repository.loadState(p.id);assert.equal(state.evidence.length,2);assert.equal(state.hypotheses.length,4);assert.equal(state.experimentResults.length,1);assert.equal(state.evidence.find(e=>e.id===resultEvidence).evidenceBasis,'observed');
 const resultPlan=await designs.getWorkspaceExperimentPlan(p.id,receipt.id);assert.equal(resultPlan.context.sourcesAvailable,true);assert.equal(resultPlan.context.sourceCutoffViolated,false);
 const citationService=await import('../apps/api/src/services/chat-citation-service.mjs');let citation=await citationService.getChatCitationEvidence(p.id,submitted.id,'S1');assert.equal(citation.resultStatus.current,true);assert.equal(citation.measurement.input.metrics[0].value,1);assert.equal(citation.quotes.length,2);
 const staleSubmitted=await chat.submitChatMessage(p.id,{message:'Reconsider this result',requestKey:'stale-result-chat',onlineAllowed:false}),staleJob=await chatStore.claimChatJob();assert.equal(staleJob.id,staleSubmitted.id);
 await chatStore.checkpointChatExecution(staleJob,savedExecution);
 c=await measurements.getMeasurementResult(p.id,experiment.id);data={...data,metrics:data.metrics.map(m=>({...m,validity:'invalid'}))};await measurements.saveMeasurementResult(p.id,experiment.id,{expectedVersion:c.version,contextHash:c.contextHash,requestId:'correct-owned-result',researcherConfirmed:true,reason:'Calibration is invalid.',input:data});
 assert.equal((await designs.getWorkspaceExperimentPlan(p.id,next.selectionId)).context.sourcesAvailable,false);selection=await selections.getResearchRecordSelection(p.id);assert.ok(!selection.evidence.some(e=>e.id===resultEvidence));
 await assert.rejects(chatStore.finishChatJob(staleJob,response),{code:'PROJECT_RESULT_CHANGED'});await chatStore.finishChatJob(staleJob,null,'Result changed during generation');
 await chatStore.controlChatJob(p.id,staleJob.id,'retry');const retried=await chatStore.claimChatJob();assert.equal(retried.id,staleJob.id);assert.deepEqual(retried.resumeState.calls,{});assert.equal(retried.resumeState.supersededCalls.length,1);
 const {createChatBudgetRuntime}=await import('../apps/api/src/services/chat-budget-policy.mjs');const retainedBudget=createChatBudgetRuntime(retried);assert.equal(retainedBudget.usedTokens,150);assert.equal(retainedBudget.usedCalls,1);
 let retryCalls=0;const correctedReply=await chat.executeChatWorkflow(retried,{retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[],totalMemoryItems:0}),generate:async({context})=>{retryCalls++;assert.equal(context.projectResultSources[0].resultVersion,2);assert.equal(context.projectResultSources[0].usable,false);return {usage:{input_tokens:80,output_tokens:20},output:{intent:'analysis',intentQuote:retried.message,materialScope:'other',retrievalScope:'none',missingInformation:[],queries:[],fileIds:[],answer:'The corrected measurement requires checking [S1].',researchNotes:'',projectMemoryUpdates:[],briefUpdates:[],nextBriefQuestions:[]}};}});assert.equal(retryCalls,1);assert.equal(correctedReply.budgetUsage.tokens,250);await chatStore.finishChatJob(retried,correctedReply);
 citation=await citationService.getChatCitationEvidence(p.id,submitted.id,'S1');assert.equal(citation.resultStatus.current,false);assert.equal(citation.resultStatus.currentVersion,2);assert.equal(citation.measurement.input.metrics[0].validity,'valid','Old citations retain their exact historical version');
 assert.equal((await designs.getWorkspaceExperimentPlan(p.id,receipt.id)).context.sourcesAvailable,false);
 state=await repository.loadState(p.id);const badEvidence=state.experimentResults[0].evidenceId,repair=await selections.prepareRecordDrivenPlan(p.id,{hypothesisIds,evidenceIds:[badEvidence],objective:'Resolve the measurement problem first.',contextHash:selection.contextHash,requestId:'repair-from-records'});const repairPlan=await designs.getWorkspaceExperimentPlan(p.id,repair.selectionId);assert.equal(repairPlan.input.metrics[0].calibration,'');assert.equal(repairPlan.readiness.status,'incomplete');
 await research.archiveResearchProject(p.id);assert.equal((await research.permanentlyDeleteResearchProject(p.id,{confirmationName:'Data-only research fixture'})).deleted,true);
});
