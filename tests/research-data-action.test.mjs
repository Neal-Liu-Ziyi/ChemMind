import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {mkdtemp,rm} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import {experimentDesignFixture} from './helpers/experiment-design-fixture.mjs';
import {measurementResultFixture} from './helpers/measurement-result-fixture.mjs';
test('result analysis executes across processes, advances the plan once and rejects revised inputs',{skip:process.env.RUN_CHAT_DATABASE_TESTS!=='1',timeout:90000},async t=>{
 const name=`auto_r_data_action_${Date.now()}`,server=process.env.TEST_DATABASE_SERVER_URL||'postgresql://auto_r:auto_r_local@127.0.0.1:54329/postgres',admin=new pg.Pool({connectionString:server});await admin.query(`CREATE DATABASE ${name}`);const url=new URL(server);url.pathname=`/${name}`;process.env.DATABASE_URL=url.href;
 const temp=await mkdtemp(path.join(os.tmpdir(),'auto-r-data-action-'));process.env.AUTO_R_UPLOADS_ROOT=temp;
 const db=await import('../apps/api/src/repositories/database.mjs');t.after(async()=>{await db.closeDatabase();try{await admin.query(`DROP DATABASE ${name}`);}finally{await admin.end();await rm(temp,{recursive:true,force:true});}});
 const repository=await import('../apps/api/src/repositories/research-state-repository.mjs');await repository.initializeResearchRepository();const research=await import('../apps/api/src/services/research-service.mjs');
 const p=(await research.createResearchProject({name:'Local result action fixture'})).project;
 for(const i of [1,2])await research.addProjectHypothesis(p.id,{title:`Explanation ${i}`,statement:`A synthetic testable explanation ${i}.`,status:'active',confidence:null,changeReason:'Synthetic workflow verification.'});
 await research.addProjectEvidence(p.id,{type:'observation',title:'Initial observation',summary:'Synthetic initial observation.',sourceType:'instrument',sourceTitle:'Synthetic record',sourceLocator:'Record 1',evidenceBasis:'observed',confidence:null,observedAt:'2026-08-01T00:00:00Z',availableToSystemAt:'2026-08-01T00:00:00Z',provenance:{}});
 const selections=await import('../apps/api/src/repositories/research-record-selection-repository.mjs'),designs=await import('../apps/api/src/repositories/workspace-experiment-repository.mjs'),progress=await import('../apps/api/src/repositories/research-progress-repository.mjs'),actions=await import('../apps/api/src/repositories/research-action-repository.mjs');
 const drain=async()=>{for(let i=0;i<40;i++)if(!await progress.refreshNextResearchProgress())return;assert.fail('Progress did not settle');};await drain();
 const selected=await selections.getResearchRecordSelection(p.id),hypothesisIds=selected.hypotheses.map(h=>h.id),chosen=await selections.prepareRecordDrivenPlan(p.id,{hypothesisIds,evidenceIds:selected.evidence.map(e=>e.id),objective:'Compare controlled synthetic groups.',contextHash:selected.contextHash,requestId:'data-action-plan-001'});
 const designInput={objective:'Compare controlled synthetic groups.',researchMode:'mechanism',hypothesisIds,...experimentDesignFixture(hypothesisIds)};
 designInput.design.runs.forEach(run=>{run.replicates=3;});designInput.design.maxRuns=12;
 let plan=await designs.getWorkspaceExperimentPlan(p.id,chosen.selectionId);plan=await designs.saveWorkspaceExperimentDraft(p.id,chosen.selectionId,{expectedVersion:plan.version,contextHash:plan.context.hash,requestId:'data-action-design-001',input:designInput});
 await designs.approveWorkspaceExperimentPlan(p.id,chosen.selectionId,{expectedVersion:plan.version,versionId:plan.versionId,contextHash:plan.context.hash,requestId:'data-action-approve-001',researcherConfirmed:true,reason:'Synthetic groups reviewed for software verification.'});
 const raw=await(await import('../apps/api/src/services/experiment-raw-files.mjs')).uploadExperimentRawFile(p.id,'signals.csv',Buffer.from('sample,value\n'+Array.from({length:12},(_,i)=>`S${i+1},${i+1}`).join('\n')+'\n'));
 const measurements=await import('../apps/api/src/repositories/measurement-result-repository.mjs'),experiments=(await repository.loadState(p.id)).experiments.sort((a,b)=>a.protocol.designRun.id.localeCompare(b.protocol.designRun.id)||a.protocol.replicateIndex-b.protocol.replicateIndex);
 assert.equal(experiments.length,12);
 for(const [i,e] of experiments.entries()){const c=await measurements.getMeasurementResult(p.id,e.id),input=measurementResultFixture(e.protocol,raw);input.sampleId=`S${i+1}`;input.metrics[0].value=i+1;input.metrics[0].analysisVersion='processing-v1';input.metrics[0].uncertainty=null;await measurements.saveMeasurementResult(p.id,e.id,{expectedVersion:0,contextHash:c.contextHash,requestId:`data-action-result-${i}`,researcherConfirmed:true,reason:'Synthetic reviewed measurement.',input});}
 const batches=await import('../apps/api/src/repositories/experiment-batch-repository.mjs'),batch=(await batches.listExperimentBatches(p.id))[0],snapshot=await batches.getExperimentBatch(p.id,batch.id);
 assert.equal(snapshot.report.statuses.recorded,12);assert.equal(snapshot.report.statuses.pending,0);
 assert.deepEqual(snapshot.report.groups.map(g=>({n:g.count,mean:g.mean})),[{n:3,mean:2},{n:3,mean:5},{n:3,mean:8},{n:3,mean:11}]);
 for(const group of snapshot.report.groups)assert.ok(Math.abs(group.sampleSd-1)<1e-12,'Sample SD matches the known three-value spread within floating-point precision');
 await db.query('DELETE FROM research_batch_refresh_queue WHERE approval_id=$1',[batch.id]);
 await db.query("INSERT INTO research_batch_analyses(id,project_id,approval_id,input_hash,report) VALUES('BATCH-historical-fixture',$1,$2,'old-policy-fixture',$3)",[p.id,batch.id,{...snapshot.report,version:'descriptive-batch-v1',comparisons:snapshot.report.comparisons.map(({uncertainty,...c})=>c)}]);
 assert.equal(await batches.queueBatchPolicyRefresh(),1);assert.equal(await batches.queueBatchPolicyRefresh(),0);assert.equal(await batches.refreshNextExperimentBatch(),true);assert.equal(await batches.queueBatchPolicyRefresh(),0);assert.equal((await batches.getExperimentBatch(p.id,batch.id)).report.version,'descriptive-batch-v3');assert.equal((await db.query('SELECT count(*)::int AS n FROM research_batch_analyses WHERE approval_id=$1',[batch.id])).rows[0].n,2);
 await drain();let planning=await progress.getResearchProgress(p.id);assert.equal(planning.automation.proposal.nextAction.kind,'analyze-data');assert.equal(planning.actionComparison.selectedKind,'analyze-data');
 const first=await actions.queueResearchAction(p.id,{},true);assert.equal(first.kind,'analyze-data');assert.equal((await actions.queueResearchAction(p.id,{},true)).id,first.id);
 const originalHypotheses=(await repository.loadState(p.id)).hypotheses;
 await new Promise((resolve,reject)=>{const child=spawn(process.execPath,['--input-type=module','-e','import {executeNextResearchAction} from "./apps/api/src/services/research-action-service.mjs"; import {closeDatabase} from "./apps/api/src/repositories/database.mjs"; await executeNextResearchAction(); await closeDatabase();'],{cwd:process.cwd(),env:process.env});let output='';child.stderr.on('data',b=>output+=b);child.on('error',reject);child.on('exit',code=>code===0?resolve():reject(new Error(output)));});
 const completed=(await actions.listResearchActions(p.id))[0];assert.equal(completed.state,'completed');assert.deepEqual(completed.result.comparisons.map(c=>c.difference),[3,6,9]);assert.equal(completed.result.formalRecordsWritten,false);assert.equal(completed.result.modelCalls,0);
 assert.equal(completed.result.version,'local-result-analysis-v2');assert.ok(completed.result.comparisons.every(c=>!c.uncertainty.reasons.includes('insufficient-replicates')));assert.equal(completed.result.comparisons[0].uncertainty.test.numericCount,3);
 assert.deepEqual((await repository.loadState(p.id)).hypotheses,originalHypotheses,'Local analysis does not revise formal hypotheses');
 await drain();planning=await progress.getResearchProgress(p.id);assert.equal(planning.automation.proposal.nextAction.kind,'propose-experiment');assert.equal(await actions.queueResearchAction(p.id,{},true),null);assert.equal(planning.state.baseline.basis,'unknown');
 const {researchProgressPlanningContext}=await import('../apps/api/src/services/research-progress-policy.mjs');assert.equal(researchProgressPlanningContext(planning).completedResultAnalyses[0].comparisons.length,3);
 assert.equal(researchProgressPlanningContext(planning).completedResultAnalyses[0].comparisons[0].uncertainty.confidenceInterval,null);
 const revise=async(value,key)=>{const c=await measurements.getMeasurementResult(p.id,experiments[3].id),input=structuredClone(c.revisions[0].input);input.metrics[0].value=value;await measurements.saveMeasurementResult(p.id,experiments[3].id,{expectedVersion:c.version,contextHash:c.contextHash,requestId:key,researcherConfirmed:true,reason:'Corrected synthetic value.',input});await drain();};
 await revise(9,'data-action-correct-001');assert.equal((await actions.listResearchActions(p.id)).find(a=>a.id===first.id).resultCurrent,false);const second=await actions.queueResearchAction(p.id,{},true);assert.notEqual(second.id,first.id);const running=await actions.claimResearchAction();assert.equal(running.id,second.id);
 const {analyzeResearchResults}=await import('../apps/api/src/services/research-data-action.mjs');const oldAnalysis=analyzeResearchResults(running.input);await revise(10,'data-action-correct-002');const correctedHypotheses=(await repository.loadState(p.id)).hypotheses;await actions.finishResearchAction(running,'completed',oldAnalysis);assert.equal((await actions.listResearchActions(p.id)).find(a=>a.id===second.id).state,'stale');
 await drain();
 const third=await actions.queueResearchAction(p.id,{},true);assert.ok(third);assert.notEqual(third.id,second.id);
 await(await import('../apps/api/src/services/research-action-service.mjs')).executeNextResearchAction();await drain();
 const refreshed=(await actions.listResearchActions(p.id)).find(a=>a.id===third.id);
 assert.equal(refreshed.state,'completed');assert.equal(refreshed.resultCurrent,true);
 assert.equal(refreshed.result.comparisons.length,3);
 refreshed.result.comparisons.forEach((c,index)=>assert.ok(Math.abs(c.difference-[5,6,9][index])<1e-12));
 const history=await measurements.getMeasurementResult(p.id,experiments[3].id);
 assert.deepEqual(history.revisions.map(r=>r.input.metrics[0].value),[10,9,4]);
 const nextSelection=await selections.getResearchRecordSelection(p.id);
 const next=await selections.prepareRecordDrivenPlan(p.id,{hypothesisIds,evidenceIds:[history.revisions[0].evidence_id],objective:'Follow up on the corrected R2 diagnostic signal.',contextHash:nextSelection.contextHash,requestId:'corrected-result-next-draft'});
 const nextPlan=await designs.getWorkspaceExperimentPlan(p.id,next.selectionId);
 assert.equal(nextPlan.context.sourcesAvailable,true);assert.equal(nextPlan.input.metrics[0].method,'Recorded assay');assert.equal(nextPlan.approval,null);
 assert.equal(nextPlan.input.design,null,'Missing next-batch conditions are not invented');
 const acceptance=(await progress.getResearchProgress(p.id)).acceptance;
 assert.equal(acceptance.status,'incomplete');assert.equal(acceptance.gates.externalResult,false,'Historical software replay is not prospective real-world acceptance');
 assert.equal(acceptance.gates.researcherReviewed,false);
 // The normal chat path must retrieve the requested older groups and their
 // current corrections, not whichever six results were recorded most recently.
 const chat=await import('../apps/api/src/services/research-chat-service.mjs'),chatStore=await import('../apps/api/src/repositories/research-chat-repository.mjs');
 for(const [message,expectedCount] of [['比较 R1 与 R2 的结果',6],['分析样品 S10 的结果',1],['分析 R99 的结果',0]]){
  const submitted=await chat.submitChatMessage(p.id,{message,requestKey:`scoped-result-${expectedCount}`,onlineAllowed:false}),job=await chatStore.claimChatJob();assert.equal(job.id,submitted.id);
  const result=await chat.executeChatWorkflow(job,{retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[],totalMemoryItems:0}),searchLocal:async()=>assert.fail('A literal result query does not need literature retrieval'),generate:async({context})=>{
   assert.equal(context.projectResultCoverage.matched,expectedCount);assert.equal(context.projectResultSources.length,expectedCount);
   const measurements=context.projectResultSources.map(s=>JSON.parse(s.text));
   if(expectedCount===6){assert.deepEqual(measurements.map(r=>r.checks[0].normalizedValue).sort((a,b)=>a-b),[1,2,3,5,6,10]);assert.ok(measurements.every(r=>['R1','R2'].includes(r.declaredProtocol.group.id)));assert.equal(measurements.find(r=>r.sampleId==='S4').version,3);}
   if(expectedCount===1){assert.equal(measurements[0].sampleId,'S10');assert.equal(measurements[0].declaredProtocol.group.id,'R4');}
   if(!expectedCount)assert.equal(context.projectResultCoverage.scope.missingReferences[0].value,'R99');
   return {output:{intent:'analysis',intentQuote:message,materialScope:'other',retrievalScope:'none',missingInformation:[],answer:expectedCount?'已保留所请求的测量记录，仍需核对可比性。 '+context.projectResultSources.map(s=>`[${s.id}]`).join(' '):'R99 没有匹配的当前结果。',queries:[],fileIds:[],researchNotes:'',projectMemoryUpdates:[],briefUpdates:[],nextBriefQuestions:[]}};
  }});await chatStore.finishChatJob(job,result);assert.equal(result.projectResultContext.length,expectedCount);assert.equal(result.projectRecordGraph.version,'current-record-graph-v2');assert.ok((await db.query('SELECT id FROM workspace_record_graph_snapshots WHERE project_id=$1 AND id=$2',[p.id,result.projectRecordGraph.snapshotId])).rowCount);
 }
 const state=await repository.loadState(p.id);assert.equal(state.hypotheses.length,2);assert.equal(state.experimentResults.length,12);assert.equal(state.experiments.length,12);assert.deepEqual(state.hypotheses,correctedHypotheses);
 const message='分析 R1 的结果',submitted=await chat.submitChatMessage(p.id,{message,requestKey:'retry-scoped-old-group',onlineAllowed:false}),job=await chatStore.claimChatJob();assert.equal(job.id,submitted.id);
 const retryDependencies={retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[],totalMemoryItems:0}),generate:async({context})=>{assert.equal(context.projectResultSources.length,3);return {usage:{input_tokens:100,output_tokens:20},output:{intent:'analysis',intentQuote:message,materialScope:'other',retrievalScope:'none',missingInformation:[],answer:'保留所请求组的记录 [S1]。',queries:[],fileIds:[],researchNotes:'',projectMemoryUpdates:[],briefUpdates:[],nextBriefQuestions:[]}};}};
 await chat.executeChatWorkflow(job,retryDependencies);await chatStore.finishChatJob(job,null,'Fixture interruption before publication');
 const c=await measurements.getMeasurementResult(p.id,experiments[0].id),corrected=structuredClone(c.revisions[0].input);corrected.metrics[0].value=99;
 await measurements.saveMeasurementResult(p.id,experiments[0].id,{expectedVersion:c.version,contextHash:c.contextHash,requestId:'correct-old-scoped-result',researcherConfirmed:true,reason:'Correct an older selected group in the isolated fixture.',input:corrected});
 const beforeRetry=(await repository.loadState(p.id)).hypotheses;
 await chatStore.controlChatJob(p.id,job.id,'retry');const retried=await chatStore.claimChatJob();assert.equal(retried.id,job.id);assert.equal(retried.resumeState.contextResetReason,'project-result-changed');assert.deepEqual(retried.resumeState.calls,{});assert.equal(retried.resumeState.supersededCalls.length,1);
 const response=await chat.executeChatWorkflow(retried,{...retryDependencies,generate:async({context})=>{const result=context.projectResultSources.map(s=>JSON.parse(s.text)).find(r=>r.sampleId==='S1');assert.equal(result.version,2);assert.equal(result.checks[0].normalizedValue,99);return retryDependencies.generate({context});}});await chatStore.finishChatJob(retried,response);assert.equal(response.budgetUsage.tokens,240);assert.deepEqual((await repository.loadState(p.id)).hypotheses,beforeRetry);
 const ask=async(message,key,check,answer)=>{
  const submitted=await chat.submitChatMessage(p.id,{message,requestKey:key,onlineAllowed:false}),job=await chatStore.claimChatJob();assert.equal(job.id,submitted.id);let calls=0;
  const reply=await chat.executeChatWorkflow(job,{retrieveSharedContext:retryDependencies.retrieveSharedContext,generate:async({context})=>{calls++;check(context);return {output:{intent:'analysis',intentQuote:message,materialScope:'other',retrievalScope:'none',missingInformation:[],answer,queries:[],fileIds:[],researchNotes:'',projectMemoryUpdates:[],briefUpdates:[],nextBriefQuestions:[]}};}});assert.equal(calls,1);await chatStore.finishChatJob(job,reply);return {job,reply};
 };
 const cited=await ask('分析样品 S10 的结果','cite-sample-ten',context=>{assert.equal(context.projectResultSources.length,1);assert.equal(JSON.parse(context.projectResultSources[0].text).sampleId,'S10');},'样品记录见 [S1]。');
 const ten=await measurements.getMeasurementResult(p.id,experiments[9].id),newTen=structuredClone(ten.revisions[0].input);newTen.metrics[0].value=11;
 await measurements.saveMeasurementResult(p.id,experiments[9].id,{expectedVersion:ten.version,contextHash:ten.contextHash,requestId:'correct-cited-sample-ten',researcherConfirmed:true,reason:'Correct a cited fixture result.',input:newTen});
 const followed=await ask('解释刚才的 S1','follow-old-citation',context=>{
  assert.equal(context.projectResultSources.length,1);const current=JSON.parse(context.projectResultSources[0].text);assert.equal(current.sampleId,'S10');assert.equal(current.version,2);assert.equal(current.checks[0].normalizedValue,11);
  const ref=context.projectResultCoverage.previousReferences.references[0];assert.equal(ref.referencedVersion,1);assert.equal(ref.currentVersion,2);assert.equal(ref.changed,true);assert.equal(ref.currentCitationId,'S1');
 },'本轮使用当前记录，先前引用版本已有变化 [S1]。');assert.ok(followed.reply.warnings.some(w=>/先前引用的结果已有变化/.test(w)));
 const evidence=await(await import('../apps/api/src/services/chat-citation-service.mjs')).getChatCitationEvidence(p.id,cited.job.id,'S1');assert.equal(evidence.resultStatus.current,false);assert.equal(evidence.measurement.input.metrics[0].value,10,'The previous citation still opens its historical value');
 await ask('比较 R1 / 1 与 R2 / 1 的结果','two-result-answer-order',context=>assert.equal(context.projectResultSources.length,2),'先说明第二个引用 [S2]，再说明第一个引用 [S1]。');
 await ask('解释第一条结果','follow-result-ordinal',context=>{assert.equal(context.projectResultSources.length,1);assert.equal(JSON.parse(context.projectResultSources[0].text).sampleId,'S4');assert.equal(context.projectResultCoverage.previousReferences.references[0].citationId,'S2');assert.equal(context.projectResultCoverage.previousReferences.references[0].currentCitationId,'S1');},'该结果已按上一条回答的出现顺序定位 [S1]。');
 const graphSubmitted=await chat.submitChatMessage(p.id,{message,requestKey:'graph-only-change-retry',onlineAllowed:false}),graphJob=await chatStore.claimChatJob();assert.equal(graphJob.id,graphSubmitted.id);
 const beforeGraphChange=await chat.executeChatWorkflow(graphJob,retryDependencies);
 const currentHypothesis=(await repository.loadState(p.id)).hypotheses[0];await research.reviseProjectHypothesis(p.id,currentHypothesis.id,{title:currentHypothesis.title,statement:currentHypothesis.statement+' A revised synthetic explanation.',status:currentHypothesis.status,confidence:currentHypothesis.confidence,changeReason:'Test graph-only retry invalidation.'});
 await assert.rejects(chatStore.finishChatJob(graphJob,beforeGraphChange),{code:'GRAPH_SOURCE_CHANGED'});await chatStore.finishChatJob(graphJob,null,'Fixture interruption before publication');
 await chatStore.controlChatJob(p.id,graphJob.id,'retry');const graphRetried=await chatStore.claimChatJob();assert.equal(graphRetried.resumeState.contextResetReason,'project-record-graph-changed');assert.deepEqual(graphRetried.resumeState.calls,{});assert.equal(graphRetried.resumeState.supersededCalls.length,1);
 const afterGraphChange=await chat.executeChatWorkflow(graphRetried,retryDependencies);assert.notEqual(afterGraphChange.projectRecordGraph.snapshotId,beforeGraphChange.projectRecordGraph.snapshotId);assert.equal(afterGraphChange.budgetUsage.tokens,240);await chatStore.finishChatJob(graphRetried,afterGraphChange);
});
