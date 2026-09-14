import test from 'node:test';
import assert from 'node:assert/strict';
import {autofillContext,validateAutofill,AUTOFILL_REVIEW} from '../src/services/experiment-autofill-policy.mjs';
import {experimentDesignFixture} from '../../../tests/helpers/experiment-design-fixture.mjs';
const plan=()=>({input:{objective:'Compare two explanations',researchMode:'mechanism',hypothesisIds:['H1','H2'],...experimentDesignFixture()},context:{stageGoal:'Compare two explanations',availableHypotheses:['H2','H1'].map(id=>({id,title:id,status:'active',statement:'Testable explanation'})),sourceChecks:[{id:'E1',label:'Original method',quote:'The assay measures the diagnostic signal.'}]}});
const output=p=>{const {objective,researchMode,hypothesisIds,...fields}=p.input;return {...fields,references:[{field:'metrics',sourceId:'E1',quote:'The assay measures the diagnostic signal.'}]};};
test('autofill keeps hypothesis IDs, citations, unknowns and explicit review separate from approval',()=>{
 const p=plan();p.input.prerequisites=['Need an actual calibration record'];const c=autofillContext(p),r=validateAutofill({...output(p),prerequisites:[]},p,c);
 assert.deepEqual(r.input.hypothesisIds,['H1','H2']);assert.ok(r.input.prerequisites.includes('Need an actual calibration record'));assert.ok(r.input.prerequisites.includes(AUTOFILL_REVIEW));assert.equal(r.approved,false);assert.equal(r.fieldBasis.design,'unverified-proposal');assert.equal(r.fieldBasis.metrics,'source-linked-proposal');
 assert.equal(r.input.design.runs.length,4);assert.equal(p.input.prerequisites.length,1);
});
test('autofill rejects invented source quotes and unknown hypothesis bindings',()=>{
 const p=plan(),c=autofillContext(p),o=output(p);
 assert.throws(()=>validateAutofill({...o,references:[{field:'design',sourceId:'E-other-project',quote:'invented'}]},p,c),/原句/);
 assert.throws(()=>validateAutofill({...o,decisionCriteria:[{...o.decisionCriteria[0],hypothesisId:'OTHER'}]},p,c),/判断条件/);
 assert.throws(()=>autofillContext({...p,context:{...p.context,availableHypotheses:[]}}),/假设/);
});
test('insufficient information can produce a useful conceptual draft without fictional groups',()=>{
 const p=plan(),r=validateAutofill({...output(p),strategy:'conceptual',design:null,metrics:[],references:[],prerequisites:['Select a real material and calibration method.']},p,autofillContext(p));
 assert.equal(r.input.design,null);assert.equal(r.input.decisionCriteria.length,2);assert.ok(r.input.prerequisites.length);assert.equal(r.input.strategy,'conceptual');
});
test('autofill retains stated equipment limits and separates them from source evidence',()=>{
 const p=plan();p.context.intake={fields:{conditions:{value:'No high-pressure equipment; calibration is not established.',basis:'user-stated'}}};
 p.context.brief={scope:['Only compare the selected substrate.'],exclusions:['No halogenated solvents.'],success_criteria:['Three independent repeats.']};
 const c=autofillContext(p);
 assert.equal(c.projectFields.conditions.basis,'user-stated');assert.match(c.projectFields.conditions.value,/not established/);
 assert.deepEqual(c.brief.exclusions,['No halogenated solvents.']);assert.equal(c.sources.length,1);
 assert.throws(()=>validateAutofill({...output(p),references:[null]},p,c),/原句/);
});
