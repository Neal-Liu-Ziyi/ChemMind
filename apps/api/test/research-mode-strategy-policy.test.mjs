import test from 'node:test';
import assert from 'node:assert/strict';
import {auditResearchModeStrategy} from '../src/services/research-mode-strategy-policy.mjs';
import {checkExperimentalDesign} from '@auto-r/contracts/experiment-design';
import {experimentReadiness} from '../src/services/workspace-experiment-policy.mjs';
import {researchStrategyFixture} from '../../../tests/helpers/research-strategy-fixture.mjs';
const context={sourcesAvailable:true,hypotheses:['H1','H2'].map(id=>({id,status:'active'}))};
test('all twelve mode/strategy combinations share the approval contract',()=>{
 for(const mode of ['reaction-optimization','reaction-discovery','mechanism'])for(const strategy of ['single-factor','factorial','adaptive','replication']){
  const input=researchStrategyFixture(mode,strategy),core=checkExperimentalDesign(input),audit=auditResearchModeStrategy(input),ready=experimentReadiness(input,context);
  assert.equal(core.status,'passed',`${mode}/${strategy}`);assert.equal(audit.status,'ready');assert.equal(ready.status,'passed');assert.equal(audit.scientificValidation,'not-assessed');assert.deepEqual(audit.findings,core.findings);
 }
});
test('resolved discovery prerequisites allow readiness while genuine unresolved work still blocks',()=>{
 const input=researchStrategyFixture('reaction-discovery','factorial');
 for(const prerequisites of [[],['','  ']])assert.equal(experimentReadiness({...input,prerequisites},context).status,'passed');
 const pending=experimentReadiness({...input,prerequisites:['Check missing product identity.']},context);assert.equal(pending.status,'incomplete');assert.equal(pending.findings.filter(f=>f.code==='UNRESOLVED_PREREQUISITES').length,1);
 assert.ok(auditResearchModeStrategy(input).reviewTopics.includes('precedent-scope-and-product-identity'));
});
test('baseline repeats, separate one-repeat runs and reordered settings use the same replication semantics',()=>{
 const input=researchStrategyFixture('mechanism','replication'),baseline=input.design.runs[0];
 input.design.runs=[{...baseline,replicates:1},{...baseline,id:'R2',role:'test',replicates:1,settings:structuredClone(baseline.settings).reverse()}];
 assert.equal(experimentReadiness(input,context).status,'passed');
 input.design.factors[0].levels.push('A1');input.design.runs[1].settings.find(s=>s.factor==='Factor A').value='A1';
 assert.ok(experimentReadiness(input,context).findings.some(f=>f.code==='REPLICATION_DESIGN_INVALID'));
});
test('source and design gaps remain blocking without duplicate or invented fit checks',()=>{
 const input=researchStrategyFixture('reaction-optimization','adaptive');input.design.adaptiveRule=null;input.metrics[0].goal='discriminate';
 const checked=experimentReadiness(input,{...context,sourcesAvailable:false});assert.ok(checked.findings.some(f=>f.code==='SOURCE_CONTEXT_CHANGED'));assert.ok(checked.findings.some(f=>f.code==='OPTIMIZATION_OBJECTIVE_REQUIRED'));assert.ok(checked.findings.some(f=>f.code==='ADAPTIVE_RULE_REQUIRED'));assert.equal(new Set(checked.findings.map(f=>f.code)).size,checked.findings.length);
});
