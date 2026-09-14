import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import pg from 'pg';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {researchStrategyFixture} from './helpers/research-strategy-fixture.mjs';
import {measurementResultFixture} from './helpers/measurement-result-fixture.mjs';
test('legacy source review is prospective, immutable, idempotent and preserves batch identities',{skip:process.env.RUN_CHAT_DATABASE_TESTS!=='1',timeout:90000},async t=>{
 const name=`auto_r_source_review_${crypto.randomBytes(8).toString('hex')}`,server=process.env.TEST_DATABASE_SERVER_URL||'postgresql://auto_r:auto_r_local@127.0.0.1:54329/postgres',admin=new pg.Pool({connectionString:server});await admin.query(`CREATE DATABASE ${name}`);const url=new URL(server);url.pathname='/'+name;process.env.DATABASE_URL=url.href;
 const temp=await mkdtemp(path.join(os.tmpdir(),'auto-r-source-review-'));process.env.AUTO_R_UPLOADS_ROOT=temp;
 const db=await import('../apps/api/src/repositories/database.mjs');t.after(async()=>{await db.closeDatabase();try{await admin.query(`DROP DATABASE ${name}`);}finally{await admin.end();await rm(temp,{recursive:true,force:true});}});
 const repo=await import('../apps/api/src/repositories/research-state-repository.mjs');await repo.initializeResearchRepository();
 const research=await import('../apps/api/src/services/research-service.mjs'),selection=await import('../apps/api/src/repositories/research-record-selection-repository.mjs'),plans=await import('../apps/api/src/repositories/workspace-experiment-repository.mjs'),review=await import('../apps/api/src/repositories/experiment-source-review-repository.mjs'),measurements=await import('../apps/api/src/repositories/measurement-result-repository.mjs'),raws=await import('../apps/api/src/services/experiment-raw-files.mjs');
 const prepare=async()=>{
  const p=(await research.createResearchProject({name:'Synthetic legacy source review'})).project;
  await research.addProjectHypothesis(p.id,{title:'Test explanation',statement:'A synthetic explanation to test review bindings.',status:'active',confidence:null,changeReason:'Software fixture'});
  await research.addProjectEvidence(p.id,{type:'unknown',title:'Planning source',summary:'An inferred planning note, not a measurement.',sourceType:'researcher-note',sourceTitle:'Fixture',sourceLocator:'fixture:planning',evidenceBasis:'inferred',confidence:null,observedAt:'2026-08-01T00:00:00Z',availableToSystemAt:'2026-08-01T00:00:00Z',provenance:{}});
  const available=await selection.getResearchRecordSelection(p.id),hypotheses=available.hypotheses.map(h=>h.id),chosen=await selection.prepareRecordDrivenPlan(p.id,{hypothesisIds:hypotheses,evidenceIds:available.evidence.map(e=>e.id),objective:'Synthetic source review',contextHash:available.contextHash,requestId:crypto.randomUUID()});
  let plan=await plans.getWorkspaceExperimentPlan(p.id,chosen.selectionId);plan=await plans.saveWorkspaceExperimentDraft(p.id,chosen.selectionId,{expectedVersion:plan.version,contextHash:plan.context.hash,requestId:crypto.randomUUID(),input:researchStrategyFixture('reaction-optimization','single-factor',hypotheses)});
  const legacy=structuredClone(plan.context);for(const h of legacy.hypotheses)delete h.evidenceRelationHash;for(const s of legacy.sourceRecords)delete s.sourceFingerprint;
  const versionId=`EPV-${crypto.randomUUID()}`;
  // Insert a historical-format fixture as a new immutable version; never disable
  // ledger guards or mutate an existing approved record to manufacture a test.
  await db.query("INSERT INTO research_experiment_plan_versions(id,plan_id,version,input,input_hash,source_context,readiness,actor,reason,request_id,request_hash) SELECT $1,plan_id,version+1,input,input_hash,$2,readiness,'researcher','Synthetic legacy fixture',$3,$3 FROM research_experiment_plan_versions WHERE id=$4",[versionId,legacy,crypto.randomUUID(),plan.versionId]);
  plan=await plans.getWorkspaceExperimentPlan(p.id,chosen.selectionId);const approval=await plans.approveWorkspaceExperimentPlan(p.id,chosen.selectionId,{expectedVersion:plan.version,versionId,contextHash:plan.context.hash,requestId:crypto.randomUUID(),researcherConfirmed:true,reason:'Approve a software-only fixture'});
  return {p,versionId,approval,legacy};
 };
 const first=await prepare(),before=(await repo.loadState(first.p.id)).experiments.map(e=>e.id),state=await review.getExperimentSourceReview(first.p.id,first.versionId);assert.equal(state.eligible,true);
 const {handleApiRequest}=await import('../apps/api/src/routes/research-routes.mjs');
 let routeStatus,routeBody;await handleApiRequest({method:'GET',headers:{}},{writeHead:s=>{routeStatus=s;},end:b=>{routeBody=JSON.parse(String(b));}},new URL(`/api/projects/${first.p.id}/experiment-source-reviews/${first.versionId}`,'http://localhost'));assert.equal(routeStatus,200);assert.equal(routeBody.contextHash,state.contextHash);assert.equal(routeBody.eligible,true);
 const input={contextHash:state.contextHash,requestId:crypto.randomUUID(),reason:'Reviewed synthetic sources; no experiments performed.',researcherConfirmed:true,unexecutedConfirmed:true};
 await assert.rejects(review.confirmExperimentSourceReview(first.p.id,first.versionId,{...input,unexecutedConfirmed:false}));
 await assert.rejects(review.confirmExperimentSourceReview(first.p.id,first.versionId,{...input,contextHash:'stale'}),/来源已变化/);
 const [a,b]=await Promise.all([review.confirmExperimentSourceReview(first.p.id,first.versionId,input),review.confirmExperimentSourceReview(first.p.id,first.versionId,input)]);assert.equal(a.receipt.id,b.receipt.id);
 assert.deepEqual((await repo.loadState(first.p.id)).experiments.map(e=>e.id),before);
 assert.deepEqual((await db.query('SELECT source_context FROM research_experiment_plan_versions WHERE id=$1',[first.versionId])).rows[0].source_context,JSON.parse(JSON.stringify(first.legacy)));
 assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM research_experiment_approvals WHERE project_id=$1',[first.p.id])).rows[0].n,1);
 assert.equal((await plans.workspaceExperimentMaterialState({query:db.query},first.p.id,first.versionId)).changed,false);
 const restart=await promisify(execFile)(process.execPath,['--input-type=module','-e',`import {workspaceExperimentMaterialState} from './apps/api/src/repositories/workspace-experiment-repository.mjs';import {query,closeDatabase} from './apps/api/src/repositories/database.mjs';try{console.log(JSON.stringify(await workspaceExperimentMaterialState({query},${JSON.stringify(first.p.id)},${JSON.stringify(first.versionId)})));}finally{await closeDatabase();}`],{env:process.env,timeout:15000});assert.equal(JSON.parse(restart.stdout).sourceReview.id,a.receipt.id);assert.equal(JSON.parse(restart.stdout).changed,false);
 await assert.rejects(db.query("UPDATE research_experiment_source_reviews SET reason='overwrite' WHERE id=$1",[a.receipt.id]),/append.only|immutable/i);
 await assert.rejects(review.confirmExperimentSourceReview(first.p.id,first.versionId,{...input,reason:'Changed reason'}),/已记录/);
 const record=async(fixture,observedAt)=>{
  const experiment=(await repo.loadState(fixture.p.id)).experiments[0],raw=await raws.uploadExperimentRawFile(fixture.p.id,'fixture.csv',Buffer.from('sample,value\nTEST,1\n')),current=await measurements.getMeasurementResult(fixture.p.id,experiment.id),value=measurementResultFixture(experiment.protocol,raw);
  value.recordingMode='prospective';value.observedAt=observedAt||new Date().toISOString();
  return measurements.saveMeasurementResult(fixture.p.id,experiment.id,{expectedVersion:current.version,contextHash:current.contextHash,requestId:crypto.randomUUID(),researcherConfirmed:true,reason:'Synthetic software measurement',input:value});
 };
 await assert.rejects(record(first,new Date(new Date(a.receipt.createdAt).getTime()-1).toISOString()),/早于来源补审/);
 const batchExperiments=(await repo.loadState(first.p.id)).experiments.slice(0,2);assert.equal(batchExperiments.length,2);
 const batchFile=await raws.uploadExperimentRawFile(first.p.id,'batch.csv',Buffer.from('sample,value\nTEST0,0\nTEST1,0\n')),entries=[];
 for(const [index,experiment] of batchExperiments.entries()){
  const current=await measurements.getMeasurementResult(first.p.id,experiment.id),value=measurementResultFixture(experiment.protocol,batchFile);value.sampleId=`TEST${index}`;value.recordingMode='prospective';value.observedAt=new Date().toISOString();value.files[0].locator=`row ${index+2}`;
  entries.push({experimentId:experiment.id,expectedVersion:current.version,contextHash:current.contextHash,researcherConfirmed:true,reason:'Synthetic batch review',input:value});
 }
 const badEntries=structuredClone(entries);badEntries[1].input.observedAt=new Date(new Date(a.receipt.createdAt).getTime()-1).toISOString();
 await assert.rejects(measurements.saveMeasurementBatch(first.p.id,{requestId:crypto.randomUUID(),researcherConfirmed:true,entries:badEntries}),/早于来源补审.*本批结果均未保存/);
 assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM experiment_result_records WHERE project_id=$1',[first.p.id])).rows[0].n,0);
 assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM measurement_batch_receipts WHERE project_id=$1',[first.p.id])).rows[0].n,0);
 const batch=await measurements.saveMeasurementBatch(first.p.id,{requestId:crypto.randomUUID(),researcherConfirmed:true,entries});assert.equal(batch.records.length,2);
 await assert.rejects(record(first,new Date(new Date(a.receipt.createdAt).getTime()-1).toISOString()),/早于来源补审/);
 await record(first);
 const h=(await repo.loadState(first.p.id)).hypotheses[0];await research.reviseProjectHypothesis(first.p.id,h.id,{title:h.title,statement:'A changed explanation after supplemental review.',status:'active',confidence:null,changeReason:'Software change fixture'});
 assert.equal((await plans.workspaceExperimentMaterialState({query:db.query},first.p.id,first.versionId)).changed,true,'Later changes invalidate the supplemental binding');
 const second=await prepare();await assert.rejects(review.getExperimentSourceReview(second.p.id,first.versionId),/没有/);await record(second);
 const blocked=await review.getExperimentSourceReview(second.p.id,second.versionId);assert.equal(blocked.eligible,false);assert.equal(blocked.recordedResults,1);
 await assert.rejects(review.confirmExperimentSourceReview(second.p.id,second.versionId,{...input,contextHash:blocked.contextHash,requestId:crypto.randomUUID()}),/已有结果/);
 await research.archiveResearchProject(first.p.id);assert.equal((await research.permanentlyDeleteResearchProject(first.p.id,{confirmationName:'Synthetic legacy source review'})).deleted,true);
});
