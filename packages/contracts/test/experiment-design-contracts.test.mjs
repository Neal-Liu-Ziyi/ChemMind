import test from 'node:test';
import assert from 'node:assert/strict';
import {checkExperimentalDesign} from '../src/experiment-design-contracts.mjs';
import {experimentDesignFixture} from '../../../tests/helpers/experiment-design-fixture.mjs';
const check=e=>checkExperimentalDesign({researchMode:'mechanism',hypothesisIds:['H1','H2'],...e});
test('factorial design checks concrete combinations and resources, not just a strategy label',()=>{
 const e=experimentDesignFixture();assert.equal(check(e).status,'passed');assert.equal(check(e).totalRuns,4);
 e.design.runs.pop();assert.ok(check(e).findings.some(f=>f.code==='FACTORIAL_COMBINATIONS_MISSING'));
 e.design.runs.push({...e.design.runs[0],id:'R4'});assert.ok(check(e).findings.some(f=>f.code==='FACTORIAL_COMBINATIONS_MISSING'));
 const cost=experimentDesignFixture();cost.design.runs[0].replicates=2;assert.ok(check(cost).findings.some(f=>f.code==='RESOURCE_LIMIT_INVALID'));
});
test('factorial coverage counts a baseline/control combination',()=>{
 const e=experimentDesignFixture();
 e.design.runs=e.design.runs.filter(run=>run.role==='baseline'||run.id!=='R4');
 e.design.runs[0].role='control';
 assert.ok(check(e).findings.some(f=>f.code==='FACTORIAL_COMBINATIONS_MISSING'));
 e.design.runs.push({id:'R4',role:'test',settings:[{factor:'Factor A',value:'A1'},{factor:'Factor B',value:'B1'}],replicates:1});
 assert.equal(check(e).findings.some(f=>f.code==='FACTORIAL_COMBINATIONS_MISSING'),false);
});
test('single-factor, replication and adaptive strategies have distinct contracts',()=>{
 const e=experimentDesignFixture();e.strategy='single-factor';assert.ok(check(e).findings.some(f=>f.code==='SINGLE_FACTOR_SCOPE_INVALID'));
 e.design.factors=e.design.factors.slice(0,1);e.design.runs=e.design.runs.filter((_,i)=>i===0||i===2).map(r=>({...r,settings:r.settings.slice(0,1)}));assert.equal(check(e).status,'passed');
 e.strategy='replication';e.design.runs=e.design.runs.slice(0,1);assert.ok(check(e).findings.some(f=>f.code==='REPLICATION_DESIGN_INVALID'));e.design.runs[0].replicates=2;assert.equal(check(e).status,'passed');
 e.strategy='adaptive';assert.ok(check(e).findings.some(f=>f.code==='ADAPTIVE_RULE_REQUIRED'));e.design.adaptiveRule={trigger:'After reviewed measurements',nextBatchRule:'Choose a new declared group and request review.',maxAdditionalRuns:2};assert.equal(check(e).status,'passed');e.design.adaptiveRule.maxAdditionalRuns=3;assert.ok(check(e).findings.some(f=>f.code==='ADAPTIVE_RULE_REQUIRED'));
});
test('unknown inputs, absent decision bindings and wrong mode objectives remain incomplete',()=>{
 const e=experimentDesignFixture();e.metrics[0].method='unknown';assert.ok(check(e).findings.some(f=>f.code==='METRIC_DEFINITION_REQUIRED'));e.metrics[0].method='Recorded assay';e.prerequisites=['Need sample identities'];assert.ok(check(e).findings.some(f=>f.code==='UNRESOLVED_PREREQUISITES'));
 assert.ok(check({...experimentDesignFixture(),researchMode:'reaction-optimization'}).findings.some(f=>f.code==='OPTIMIZATION_OBJECTIVE_REQUIRED'));
 assert.ok(check({...experimentDesignFixture(),decisionCriteria:[]}).findings.some(f=>f.code==='DECISION_CRITERIA_REQUIRED'));
 assert.equal(check({design:null}).status,'incomplete');
});
test('cleared prerequisites and blank textarea lines do not block a complete design',()=>{
 const e=experimentDesignFixture();e.prerequisites=['','  '];e.controls.push('');e.design.factors[0].levels.push('');e.design.fixedConditions.push('');assert.equal(check(e).status,'passed');assert.equal(e.design.factors[0].levels.length,3,'Checking does not mutate the editable draft');
});
