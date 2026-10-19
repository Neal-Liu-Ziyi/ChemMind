import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {Readable} from 'node:stream';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

test('feedback revision, dependency locality, formal measurement provenance and explicit revocable cross-project reuse',
 {skip:process.env.RUN_CHAT_DATABASE_TESTS!=='1',timeout:120000},async t=>{
 const name=`auto_r_scheme_feedback_test_${Date.now()}`,server=process.env.TEST_DATABASE_SERVER_URL||'postgresql://auto_r:auto_r_local@127.0.0.1:54329/postgres',admin=new pg.Pool({connectionString:server,connectionTimeoutMillis:5000});
 await admin.query(`CREATE DATABASE ${name}`);const url=new URL(server);url.pathname=`/${name}`;process.env.DATABASE_URL=url.href;
 const temp=await mkdtemp(path.join(os.tmpdir(),'auto-r-scheme-feedback-'));process.env.AUTO_R_UPLOADS_ROOT=temp;
 const db=await import('../apps/api/src/repositories/database.mjs');
 t.after(async()=>{await db.closeDatabase();try{await admin.query(`DROP DATABASE ${name}`);}finally{await admin.end();await rm(temp,{recursive:true,force:true});}});
 assert.equal((await db.query('SELECT current_database() AS name')).rows[0].name,name);
 const state=await import('../apps/api/src/repositories/research-state-repository.mjs');await state.initializeResearchRepository();
 const research=await import('../apps/api/src/services/research-service.mjs'),chat=await import('../apps/api/src/services/research-chat-service.mjs'),substrates=await import('../apps/api/src/repositories/substrate-exploration-repository.mjs'),repo=await import('../apps/api/src/repositories/research-scheme-repository.mjs'),feedback=await import('../apps/api/src/repositories/scheme-feedback-repository.mjs');
 const fixtures=await import('../apps/api/test/fixtures/research-scheme-fixtures.mjs'),{feedbackInput}=await import('../apps/api/test/fixtures/scheme-feedback-fixtures.mjs'),policy=await import('../apps/api/src/services/substrate-exploration-policy.mjs'),service=await import('../apps/api/src/services/research-scheme-service.mjs');
 const program=(await research.createResearchProgram({name:'Feedback fixture program'})).program;
 const p=(await research.createResearchProject({name:'Feedback source',programId:program.id})).project,other=(await research.createResearchProject({name:'Feedback destination',programId:program.id})).project,third=(await research.createResearchProject({name:'Unshared project',programId:program.id})).project;
 const contract={...fixtures.contract,targetPerCategory:5,repairRounds:0,missingEssentials:[],output:'具体底物'};
 async function seed(project){
  const job=await chat.submitChatMessage(project.id,{message:'软件测试：探索并形成方案',requestKey:'fixture-chat'});
  const exploration=await substrates.createSubstrateExploration(project.id,{originJobId:job.id,requestKey:job.id,contract});
  const task=await substrates.claimSubstrateTask(),records=await policy.prepareSubstrateCandidates([{name:'acetic acid',smiles:'CC(=O)O',rationale:'fixture',scopeFit:'fits',scopeReason:'fixture',reactionSites:[],uncertainty:[],evidence:[]}],[],contract,task.category);
  await substrates.completeSubstrateRound(task,records,{summary:'fixture',coverage:policy.assessCoverage(records,contract)},{},{repair:false});
  const scheme=await repo.createResearchScheme(project.id,{explorationId:exploration.id,originJobId:job.id,requestKey:'fixture-scheme',request:fixtures.request});
  await service.executeResearchScheme(await repo.claimResearchScheme(),{...fixtures.harness().deps,repository:repo});return repo.getResearchScheme(project.id,scheme.id);
 }
 let origin=await seed(p),destination=await seed(other);const original=structuredClone(origin);
 const rowId=origin.result.screenings[0].id;
 const payload={requestKey:'feedback-first',expectedVersion:origin.version,rowId,input:feedbackInput(),researcherConfirmed:true,reason:'Record synthetic fixture observation.'};
 await assert.rejects(feedback.saveSchemeFeedback(p.id,origin.id,{...payload,researcherConfirmed:false}),/确认/);
 await assert.rejects(feedback.saveSchemeFeedback(other.id,origin.id,payload),/更新/);
 const submitted=await feedback.saveSchemeFeedback(p.id,origin.id,payload);
 assert.equal(submitted.version,2);assert.equal((await feedback.saveSchemeFeedback(p.id,origin.id,payload)).id,submitted.id);
 await assert.rejects(feedback.saveSchemeFeedback(p.id,origin.id,{...payload,reason:'Different content'}),/同一反馈/);
 origin=await repo.getResearchScheme(p.id,submitted.id);assert.equal(origin.budget.calls,0);assert.equal(origin.result.feedback[0].input.metric.value,null);assert.equal(origin.result.hypotheses[0].decision,'reassess');
 assert.deepEqual((await repo.getResearchScheme(p.id,original.id)).result.screenings,original.result.screenings,'Historical conditions stay immutable');
 assert.deepEqual(origin.result.coverage,original.result.coverage);assert.deepEqual(origin.result.screenings.map(s=>s.parameters),original.result.screenings.map(s=>s.parameters));
 assert.equal(await substrates.claimSubstrateTask(),null,'No category rerun');assert.equal(await repo.claimResearchScheme(),null,'No full scheme rerun');
 assert.deepEqual(await feedback.availableSharedFeedback(other.id),[]);assert.deepEqual(destination.result.sharedLessons,[]);
 const share={requestKey:'share-first',targetProjectId:other.id,action:'allow',researcherConfirmed:true,reason:'Allow bounded reuse in fixture destination.'};
 const allowed=await feedback.shareSchemeFeedback(p.id,submitted.feedback.id,share);assert.equal((await feedback.shareSchemeFeedback(p.id,submitted.feedback.id,share)).id,allowed.id);
 assert.equal((await feedback.availableSharedFeedback(other.id)).length,1);assert.deepEqual(await feedback.availableSharedFeedback(third.id),[]);
 const importing={requestKey:'import-first',expectedVersion:destination.version,shareId:allowed.id,researcherConfirmed:true,reason:'Review fixture applicability.',applicability:'Compare the assay control.',differences:'Different candidate; no efficacy transfer.',exceptions:'Recheck calibration and actual conditions.'};
 await assert.rejects(feedback.importSharedFeedback(other.id,destination.id,{...importing,differences:''}),/差异/);
 const imported=await feedback.importSharedFeedback(other.id,destination.id,importing);destination=await repo.getResearchScheme(other.id,imported.id);
 assert.equal(destination.result.feedback.length,0,'Foreign observation is never a local experiment');assert.equal(destination.result.sharedLessons.length,1);assert.equal(destination.result.sharedLessons[0].sourceState.available,true);
 assert.ok((await repo.relevantSchemeLessons(other.id,contract,'acids')).some(l=>l.shareId===allowed.id),'Accepted lesson reaches later research');
 const separate=(await research.createResearchProgram({name:'Different fixture program'})).program;
 await db.query('UPDATE projects SET program_id=$2 WHERE id=$1',[other.id,separate.id]);
 assert.deepEqual(await feedback.availableSharedFeedback(other.id),[]);assert.equal((await repo.getResearchScheme(other.id,destination.id)).result.sharedLessons[0].sourceState.available,false);
 await db.query('UPDATE projects SET program_id=$2 WHERE id=$1',[other.id,program.id]);
 await research.archiveResearchProject(p.id);assert.deepEqual(await feedback.availableSharedFeedback(other.id),[]);await research.restoreResearchProject(p.id);
 await feedback.shareSchemeFeedback(p.id,submitted.feedback.id,{...share,requestKey:'revoke-first',action:'revoke',reason:'Revoke fixture sharing.'});
 assert.deepEqual(await feedback.availableSharedFeedback(other.id),[]);destination=await repo.getResearchScheme(other.id,destination.id);assert.equal(destination.result.sharedLessons[0].sourceState.available,false);
 assert.ok(!(await repo.relevantSchemeLessons(other.id,contract,'acids')).some(l=>l.shareId===allowed.id));
 await assert.rejects(feedback.verifySchemeFeedbackInput(other.id,{sharedLessons:destination.result.sharedLessons}),e=>e.code==='PAPER_SOURCE_CHANGED');
 await assert.rejects(feedback.importSharedFeedback(other.id,destination.id,{...importing,requestKey:'revoked-import',expectedVersion:destination.version}),/撤回|变化/);
 const correctedInput={...feedbackInput(),summary:'Corrected fixture: analytical yield 35%.',outcome:'observation',metric:{...feedbackInput().metric,status:'measured',value:35}};
 const correction={...payload,requestKey:'feedback-correction',expectedVersion:origin.version,rootId:submitted.feedback.rootId,expectedFeedbackRevision:1,input:correctedInput,reason:'Correct fixture transcription.'};
 const corrected=await feedback.saveSchemeFeedback(p.id,origin.id,correction);origin=await repo.getResearchScheme(p.id,corrected.id);
 assert.equal(origin.result.feedback.length,1);assert.equal(origin.result.feedback[0].revision,2);assert.equal(origin.result.feedback[0].input.metric.value,35);
 const history=await feedback.schemeFeedbackHistory(p.id,submitted.feedback.rootId);assert.equal(history.length,2);assert.equal(history[1].input.metric.value,null);
 assert.deepEqual(await feedback.schemeFeedbackHistory(other.id,submitted.feedback.rootId),[]);
 assert.equal((await repo.getResearchScheme(p.id,submitted.id)).result.feedback[0].sourceState.available,false);
 await assert.rejects(feedback.shareSchemeFeedback(p.id,submitted.feedback.id,{...share,requestKey:'old-result-share'}),/当前有效/);
 await assert.rejects(db.query("UPDATE research_scheme_feedback SET reason='overwrite' WHERE id=$1",[corrected.feedback.id]),/append-only/);
 const race=await Promise.allSettled(['a','b'].map(suffix=>feedback.saveSchemeFeedback(p.id,origin.id,{...correction,rootId:corrected.feedback.rootId,expectedFeedbackRevision:2,expectedVersion:origin.version,requestKey:`race-feedback-${suffix}`})));
 assert.equal(race.filter(r=>r.status==='fulfilled').length,1);origin=await repo.latestResearchScheme(p.id);
 // Link the real approved-experiment measurement contract, including file hash
 // verification, rather than treating client-supplied numeric fields as truth.
 const selection=await import('../apps/api/src/repositories/research-record-selection-repository.mjs'),designs=await import('../apps/api/src/repositories/workspace-experiment-repository.mjs'),raw=await import('../apps/api/src/services/experiment-raw-files.mjs'),measurements=await import('../apps/api/src/repositories/measurement-result-repository.mjs');
 const {experimentDesignFixture}=await import('./helpers/experiment-design-fixture.mjs'),{measurementResultFixture}=await import('./helpers/measurement-result-fixture.mjs');
 for(const i of [1,2])await research.addProjectHypothesis(p.id,{title:`Fixture ${i}`,statement:`Testable fixture explanation ${i}.`,status:'active',confidence:null,changeReason:'Software fixture.'});
 await research.addProjectEvidence(p.id,{type:'observation',title:'Synthetic baseline',summary:'Software fixture only.',sourceType:'instrument',sourceTitle:'Fixture notebook',sourceLocator:'A',evidenceBasis:'observed',confidence:null,observedAt:'2020-01-01T00:00:00Z',availableToSystemAt:'2020-01-01T00:00:00Z',provenance:{researcherConfirmed:true}});
 const current=await selection.getResearchRecordSelection(p.id),hypothesisIds=current.hypotheses.map(h=>h.id),chosen=await selection.prepareRecordDrivenPlan(p.id,{hypothesisIds,evidenceIds:current.evidence.map(e=>e.id),objective:'Compare synthetic observations.',contextHash:current.contextHash,requestId:'feedback-plan-fixture'});
 let plan=await designs.getWorkspaceExperimentPlan(p.id,chosen.selectionId);const design=experimentDesignFixture(hypothesisIds);design.metrics=[{...design.metrics[0],name:'Yield',basis:'analytical-yield',unit:'%'}];
 plan=await designs.saveWorkspaceExperimentDraft(p.id,chosen.selectionId,{expectedVersion:plan.version,contextHash:plan.context.hash,requestId:'feedback-draft-fixture',input:{objective:'Compare synthetic observations.',researchMode:'mechanism',hypothesisIds,...design}});
 await designs.approveWorkspaceExperimentPlan(p.id,chosen.selectionId,{expectedVersion:plan.version,versionId:plan.versionId,contextHash:plan.context.hash,requestId:'feedback-approve-fixture',researcherConfirmed:true,reason:'Approve software fixture.'});
 const experiment=(await state.loadState(p.id)).experiments[0],file=await raw.uploadExperimentRawFile(p.id,'fixture.csv',Buffer.from('sample,yield\nfixture,41\n'));
 let context=await measurements.getMeasurementResult(p.id,experiment.id),measurementInput=measurementResultFixture(experiment.protocol,file);measurementInput.metrics[0].value=41;
 context=await measurements.saveMeasurementResult(p.id,experiment.id,{expectedVersion:0,contextHash:context.contextHash,requestId:'feedback-measurement-first',researcherConfirmed:true,reason:'Synthetic measured data.',input:measurementInput});
 const linked=await feedback.saveSchemeFeedback(p.id,origin.id,{...payload,requestKey:'feedback-link-formal',expectedVersion:origin.version,input:{...correctedInput,metric:{...correctedInput.metric,value:99}},source:{experimentId:experiment.id,revisionId:context.revisions[0].id,metricName:'Yield'}});
 assert.equal(linked.feedback.input.metric.value,41,'Server binds saved measurement, ignoring forged numeric payload');assert.equal(linked.feedback.input.files[0].sha256,file.sha256);
 assert.equal((await repo.getResearchScheme(p.id,linked.id)).result.feedback.at(-1).sourceState.available,true);
 await measurements.saveMeasurementResult(p.id,experiment.id,{expectedVersion:context.version,contextHash:context.contextHash,requestId:'feedback-measurement-correction',researcherConfirmed:true,reason:'Correct synthetic result.',input:{...measurementInput,metrics:measurementInput.metrics.map(m=>({...m,value:42}))}});
 assert.equal((await repo.getResearchScheme(p.id,linked.id)).result.feedback.at(-1).sourceState.available,false);
 // Exercise user-facing routes against real repositories, without listening on
 // a port or restarting the active tester service.
 const {handleApiRequest}=await import('../apps/api/src/routes/research-routes.mjs');
 const route=async(pathname,method='GET',body=null)=>{const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);req.method=method;req.headers={'content-type':'application/json'};let status,result;await handleApiRequest(req,{writeHead:s=>{status=s;},end:b=>{result=JSON.parse(b);}},new URL(pathname,'http://localhost'));return {status,result};};
 const base=`/api/projects/${p.id}/research-schemes/${linked.id}`;
 assert.equal((await route(base+'/feedback-history?rootId='+submitted.feedback.rootId)).result.length,3);
 assert.equal((await route(base+'/feedback-options')).result.targets.length,2);
 const report=await route(base+'/report');assert.match(report.result.markdown,/实验反馈与局部更新/);assert.match(report.result.html,/正式测量已有新版/);
 assert.notEqual((await route(`/api/projects/${third.id}/research-schemes/${linked.id}/feedback-options`)).status,200);
 const latestContext=await measurements.getMeasurementResult(p.id,experiment.id);
 const rebind=await route(base+'/feedback','POST',{...payload,requestKey:'feedback-rebind-route',expectedVersion:linked.version,input:correctedInput,source:{experimentId:experiment.id,revisionId:latestContext.revisions[0].id,metricName:'Yield'}});
 assert.equal(rebind.status,201,JSON.stringify(rebind.result));assert.equal(rebind.result.feedback.input.metric.value,42);
 // A missing/altered raw file invalidates a linked observation and shared use.
 const fileRow=(await db.query('SELECT storage_path FROM experiment_raw_files WHERE id=$1',[file.id])).rows[0];
 await writeFile(path.join(temp,'experiment-raw',fileRow.storage_path),'changed fixture bytes');
 assert.equal((await repo.getResearchScheme(p.id,rebind.result.id)).result.feedback.at(-1).sourceState.available,false);
});
