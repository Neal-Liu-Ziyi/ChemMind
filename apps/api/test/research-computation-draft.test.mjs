import test from 'node:test';
import assert from 'node:assert/strict';
import {validateComputationDraft,checkComputationProgram} from '../src/services/research-computation-draft-policy.mjs';
const output={status:'draft',method:'Average',program:"import statistics\nRESULT={'mean':statistics.mean([1,2,3])}",expectedOutput:'Mean',limits:{maxDurationMs:5000,maxOutputBytes:4000},missingInputs:[],explanation:'Unexecuted draft.'};
test('generated computation definitions remain drafts and missing inputs produce no executable program',()=>{
 assert.equal(validateComputationDraft(output).definition.method,'Average');
 assert.equal(validateComputationDraft({...output,status:'needs-input',missingInputs:['Provide measurements']}).definition,null);
 assert.throws(()=>validateComputationDraft({...output,missingInputs:['Unresolved units']}));assert.throws(()=>validateComputationDraft({...output,limits:{maxDurationMs:300000,maxOutputBytes:4000}}));
});
test('program checking parses but does not execute generated Python, and rejects unsupported imports or dynamic execution',async()=>{
 await checkComputationProgram(output.program);
 await checkComputationProgram("raise RuntimeError('This must never execute during syntax checking')\nRESULT={}");
 for(const program of ['RESULT = {','import numpy\nRESULT={}','RESULT=eval(INPUT["source"])','import os\nRESULT={}','from . import local\nRESULT={}'])await assert.rejects(checkComputationProgram(program));
});
