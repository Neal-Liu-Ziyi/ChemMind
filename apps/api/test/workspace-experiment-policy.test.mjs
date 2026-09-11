import test from 'node:test';
import assert from 'node:assert/strict';
import {validateExperimentDraft,experimentReadiness,experimentHash} from '../src/services/workspace-experiment-policy.mjs';
import {experimentDesignFixture} from '../../../tests/helpers/experiment-design-fixture.mjs';
const input=()=>({objective:'Synthetic experiment',researchMode:'mechanism',hypothesisIds:['H1','H2'],...experimentDesignFixture()});
test('draft storage permits explicit missing inputs without granting readiness or authority',()=>{
 const empty={...input(),design:null,metrics:[]};assert.deepEqual(validateExperimentDraft(empty),empty);
 const checked=experimentReadiness(empty,{sourcesAvailable:true,hypotheses:[{id:'H1',status:'active'},{id:'H2',status:'active'}]});assert.equal(checked.status,'incomplete');
 assert.throws(()=>validateExperimentDraft({...input(),executionAuthority:'automatic'}));
 assert.equal(experimentReadiness(input(),{sourcesAvailable:false,sourceCutoffViolated:true,hypotheses:[]}).findings.some(f=>f.code==='SOURCE_AFTER_CUTOFF'),true);
});
test('source-context dates and database JSON key order retain the same identity',()=>{
 const when=new Date('2026-09-12T00:00:00Z');assert.equal(experimentHash({date:when,version:1}),experimentHash({version:1,date:when.toISOString()}));
});
