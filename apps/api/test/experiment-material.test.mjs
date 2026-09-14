import test from 'node:test';
import assert from 'node:assert/strict';
import {experimentMaterialHash,experimentMaterialChanges} from '../src/services/workspace-experiment-policy.mjs';
import {acceptanceEvidenceGates} from '../src/repositories/research-acceptance-repository.mjs';
const base={project:{id:'P'},brief:null,intake:{version:1},stageGoal:'Compare explanations',reviewId:'R',hypotheses:[{id:'H',version:1,statement:'Original hypothesis',status:'active',evidenceRelationHash:'links'}],sourceRecords:[{id:'E',sourceFingerprint:'source'}],sourcesAvailable:true,sourceAnnotations:[],sourceCutoffViolated:false};
test('external result acceptance preserves both original approval and supplemental review time boundaries',()=>{
 const snapshot={approval:{createdAt:'2026-09-01T10:00:00Z',sourceReviewedAt:'2026-09-02T10:00:00Z',planned:1,hypothesisIds:[]},material:{changed:false},results:[{id:'R',version:1,usable:true,identityValid:true,confirmed:true,origin:'project-experiment',recordingMode:'prospective',observedAt:'2026-09-01T12:00:00Z',files:[{valid:true}]}],hypotheses:[],analyses:[],completedChannels:[],executedActions:[],filesBounded:false};
 assert.equal(acceptanceEvidenceGates(snapshot).externalResult,false);
 assert.equal(acceptanceEvidenceGates({...snapshot,results:[{...snapshot.results[0],observedAt:'2026-09-02T10:00:00Z'}]}).externalResult,true);
 assert.equal(acceptanceEvidenceGates({...snapshot,results:[{...snapshot.results[0],observedAt:'2026-09-02T12:00:00Z',recordingMode:'historical-replay'}]}).externalResult,false);
 assert.equal(acceptanceEvidenceGates({...snapshot,approval:{...snapshot.approval,sourceReviewedAt:null}}).externalResult,true);
 assert.equal(acceptanceEvidenceGates({...snapshot,approval:{...snapshot.approval,sourceReviewedAt:'2026-08-31T10:00:00Z'},results:[{...snapshot.results[0],observedAt:'2026-09-01T09:00:00Z'}]}).externalResult,false);
});
test('material binding detects hypothesis content/version changes even when relationships do not change',()=>{
 assert.equal(experimentMaterialHash(base),experimentMaterialHash(structuredClone(base)));
 for(const patch of [{version:2},{statement:'Different hypothesis'},{status:'retired'}]){const next={...base,hypotheses:[{...base.hypotheses[0],...patch}]};assert.notEqual(experimentMaterialHash(base),experimentMaterialHash(next));assert.ok(experimentMaterialChanges(base,next).some(c=>c.key==='hypotheses'));}
 const feedback={...base,hypotheses:[{...base.hypotheses[0],version:2,definitionVersion:1,status:'supported'}]};assert.equal(experimentMaterialHash(base),experimentMaterialHash(feedback),'Assessment updates do not redefine an unchanged hypothesis');
 const legacy=structuredClone(base);delete legacy.hypotheses[0].evidenceRelationHash;delete legacy.sourceRecords[0].sourceFingerprint;
 assert.deepEqual(experimentMaterialChanges(legacy,base).map(c=>({key:c.key,missing:c.previousBindingMissing})),[{key:'hypothesisRelations',missing:true},{key:'sourceRecords',missing:true}]);
 assert.ok(experimentMaterialChanges(legacy,base).every(c=>c.knownContentChanged===false));
 const changedSource={...base,sourceRecords:[{...base.sourceRecords[0],summary:'New source content'}]};
 assert.deepEqual(experimentMaterialChanges(legacy,changedSource).find(c=>c.key==='sourceRecords'),{key:'sourceRecords',previousBindingMissing:true,knownContentChanged:true});
 const older={...legacy,hypotheses:[...legacy.hypotheses,{id:'H2',version:1,statement:'Second',status:'active',evidenceRelationHash:'old'}]},newer={...base,hypotheses:[...base.hypotheses,{...older.hypotheses[1],evidenceRelationHash:'changed'}]};
 assert.deepEqual(experimentMaterialChanges(older,newer).find(c=>c.key==='hypothesisRelations'),{key:'hypothesisRelations',previousBindingMissing:true,knownContentChanged:true});
});
test('research acceptance binds the reviewed definition while allowing result-feedback assessment versions',()=>{
 const hypotheses=[1,2].map(i=>({id:`H${i}`,current_version:1,statement:`Hypothesis ${i}`,status:'active'}));
 const snapshot={approval:{researchMode:'mechanism',planned:1,hypothesisIds:hypotheses.map(h=>h.id),sourceHypotheses:hypotheses.map(h=>({id:h.id,version:1,statement:h.statement}))},material:{changed:false},results:[],hypotheses,analyses:[],completedChannels:[],executedActions:[],filesBounded:false};
 assert.equal(acceptanceEvidenceGates(snapshot).hypothesesReviewed,true);
 for(const researchMode of ['reaction-optimization','reaction-discovery','mechanism',undefined,'unknown']){
  const single={...snapshot,approval:{...snapshot.approval,researchMode,hypothesisIds:['H1']}};
  assert.equal(acceptanceEvidenceGates(single).hypothesesReviewed,['reaction-optimization','reaction-discovery'].includes(researchMode));
  assert.equal(acceptanceEvidenceGates({...single,approval:{...single.approval,sourceHypotheses:[]}}).hypothesesReviewed,false);
 }
 assert.equal(acceptanceEvidenceGates({...snapshot,approval:{...snapshot.approval,hypothesisIds:['H1','H1']}}).hypothesesReviewed,false);
 for(const patch of [{current_version:2},{statement:'New statement'},{status:'retired'}])assert.equal(acceptanceEvidenceGates({...snapshot,hypotheses:[{...hypotheses[0],...patch},hypotheses[1]]}).hypothesesReviewed,false);
 assert.equal(acceptanceEvidenceGates({...snapshot,hypotheses:[{...hypotheses[0],current_version:2,definitionVersion:1,status:'supported'},hypotheses[1]]}).hypothesesReviewed,true);
});
