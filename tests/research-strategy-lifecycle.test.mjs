import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {researchStrategyFixture} from './helpers/research-strategy-fixture.mjs';

test('discovery prerequisites can be resolved and all strategy approvals preserve experimental boundaries',{skip:process.env.RUN_CHAT_DATABASE_TESTS!=='1',timeout:90000},async t=>{
 const name=`auto_r_strategy_${Date.now()}`,server=process.env.TEST_DATABASE_SERVER_URL||'postgresql://auto_r:auto_r_local@127.0.0.1:54329/postgres',admin=new pg.Pool({connectionString:server});await admin.query(`CREATE DATABASE ${name}`);
 const url=new URL(server);url.pathname='/'+name;process.env.DATABASE_URL=url.href;
 const db=await import('../apps/api/src/repositories/database.mjs');t.after(async()=>{await db.closeDatabase();await admin.query(`DROP DATABASE ${name}`);await admin.end();});
 const repo=await import('../apps/api/src/repositories/research-state-repository.mjs');await repo.initializeResearchRepository();
 const research=await import('../apps/api/src/services/research-service.mjs'),selection=await import('../apps/api/src/repositories/research-record-selection-repository.mjs'),plans=await import('../apps/api/src/repositories/workspace-experiment-repository.mjs');
 for(const mode of ['reaction-optimization','reaction-discovery','mechanism']){
  const hypothesisCount=mode==='mechanism'?2:1;
  const p=(await research.createResearchProject({name:`Synthetic ${mode} approval test`})).project;
  for(let n=1;n<=hypothesisCount;n++)await research.addProjectHypothesis(p.id,{title:`Synthetic hypothesis ${n}`,statement:`Testable software fixture explanation ${n}.`,status:'active',confidence:null,changeReason:'Software lifecycle test only.'});
  await research.addProjectEvidence(p.id,{type:'unknown',title:'Synthetic planning basis',summary:'Researcher planning note for software tests, not an experimental observation.',sourceType:'researcher-note',sourceTitle:'Fixture',sourceLocator:'fixture:strategy',evidenceBasis:'inferred',confidence:null,observedAt:'2026-08-01T00:00:00Z',availableToSystemAt:'2026-08-01T00:00:00Z',provenance:{}});
  const available=await selection.getResearchRecordSelection(p.id),hypothesisIds=available.hypotheses.map(h=>h.id);
  for(const strategy of ['single-factor','factorial','adaptive','replication']){
   const chosen=await selection.prepareRecordDrivenPlan(p.id,{hypothesisIds,evidenceIds:available.evidence.map(e=>e.id),objective:`Synthetic ${mode}/${strategy}`,contextHash:(await selection.getResearchRecordSelection(p.id)).contextHash,requestId:`select-${mode}-${strategy}`});
   let plan=await plans.getWorkspaceExperimentPlan(p.id,chosen.selectionId),input=researchStrategyFixture(mode,strategy,hypothesisIds);
   if(mode==='reaction-discovery'){
    plan=await plans.saveWorkspaceExperimentDraft(p.id,chosen.selectionId,{expectedVersion:plan.version,contextHash:plan.context.hash,requestId:`pending-${strategy}`,input:{...input,prerequisites:['Resolve the missing product identification input.']}});
    assert.equal(plan.readiness.status,'incomplete');
    await assert.rejects(plans.approveWorkspaceExperimentPlan(p.id,chosen.selectionId,{expectedVersion:plan.version,versionId:plan.versionId,contextHash:plan.context.hash,requestId:`reject-pending-${strategy}`,researcherConfirmed:true,reason:'Synthetic pending approval must fail.'}),{code:'EXPERIMENT_DESIGN_INCOMPLETE'});
   }
   plan=await plans.saveWorkspaceExperimentDraft(p.id,chosen.selectionId,{expectedVersion:plan.version,contextHash:plan.context.hash,requestId:`resolved-${mode}-${strategy}`,input});
   assert.equal(plan.readiness.status,'passed',`${mode}/${strategy}`);assert.equal(plan.readiness.strategyAudit.scientificValidation,'not-assessed');
   const request={expectedVersion:plan.version,versionId:plan.versionId,contextHash:plan.context.hash,requestId:`approve-${mode}-${strategy}`,researcherConfirmed:true,reason:'Approve synthetic groups only; no experiment is performed.'};
   const first=await plans.approveWorkspaceExperimentPlan(p.id,chosen.selectionId,request),again=await plans.approveWorkspaceExperimentPlan(p.id,chosen.selectionId,request);
   assert.equal(again.id,first.id);assert.equal(first.records.total,input.design.runs.reduce((n,r)=>n+r.replicates,0));
   const {readResearchAcceptanceSnapshot,acceptanceEvidenceGates}=await import('../apps/api/src/repositories/research-acceptance-repository.mjs');
   const snapshot=await readResearchAcceptanceSnapshot(p.id);
   assert.equal(snapshot.approval.researchMode,mode);assert.equal(snapshot.approval.hypothesisIds.length,hypothesisCount);
   assert.equal(acceptanceEvidenceGates(snapshot).hypothesesReviewed,true,`${mode}/${strategy} approved hypotheses remain acceptable`);
  }
  const state=await repo.loadState(p.id);assert.equal(state.experimentResults.length,0);assert.equal(state.evidence.length,1);assert.equal(state.hypotheses.length,hypothesisCount);assert.ok(state.experiments.every(e=>e.status==='awaiting-result'));
 }
});
