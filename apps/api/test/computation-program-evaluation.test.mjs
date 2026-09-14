import test from 'node:test';
import assert from 'node:assert/strict';
import {computationProgramCases,scoreComputationProgramOutput,evaluateComputationProgram} from '../src/services/computation-program-evaluation.mjs';
import {computationOutcome} from '../src/services/research-computation-action.mjs';
test('program scoring distinguishes valid zero slopes, invalid-input diagnostics and misleading numeric output',()=>{
 const cases=computationProgramCases();assert.equal(scoreComputationProgramOutput(cases.find(c=>c.id==='flat-outcome'),{slope:0,intercept:1}),true);
 const invalid=cases.find(c=>c.id==='mismatched-lengths');assert.equal(scoreComputationProgramOutput(invalid,{slope:-.2,intercept:1.3}),false);assert.equal(scoreComputationProgramOutput(invalid,{status:'needs-input',issues:['Columns have different lengths']}),true);assert.equal(scoreComputationProgramOutput(invalid,{status:'needs-input',issues:['Bad data'],slope:0}),false);
});
test('a broken execution environment cannot count as successful input validation',async()=>{
 const result=await evaluateComputationProgram({program:'fixture'},async()=>{throw Object.assign(new Error('Runtime missing'),{code:'COMPUTATION_RUNTIME_UNAVAILABLE'});});assert.equal(result.passed,false);assert.ok(result.cases.every(c=>!c.passed));
});
test('input diagnostics remain distinct from produced numeric output',()=>{assert.deepEqual(computationOutcome({status:'needs-input',issues:['Columns differ']}),{status:'needs-input',issues:['Columns differ']});assert.equal(computationOutcome({slope:0,intercept:1}).status,'output-produced');});
