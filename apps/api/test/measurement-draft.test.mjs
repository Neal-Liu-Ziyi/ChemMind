import test from 'node:test';
import assert from 'node:assert/strict';
import {validateMeasurementDraft} from '../src/services/measurement-draft-policy.mjs';
import {measurementResultFixture} from '../../../tests/helpers/measurement-result-fixture.mjs';
const input=()=>measurementResultFixture({metrics:[{name:'Signal',unit:'a.u.'}],hypothesisBindings:[{id:'H1'}]},{id:'RAW1',sha256:'a'.repeat(64)});
test('incomplete measurement drafts preserve zero, missing and simulated origin without retaining approval',()=>{
 const data={input:{...input(),sampleId:'',summary:'',origin:'simulation',researcherConfirmed:true},reason:'',reconcileHypotheses:true,researcherConfirmed:true,baseResultVersion:0,baseContextHash:'old'};
 data.input.metrics[0].status='missing';data.input.metrics[0].value=null;
 const normalized=validateMeasurementDraft('result-EXP1',data);assert.equal(normalized.input.origin,'simulation');assert.equal(normalized.input.metrics[0].value,null);assert.equal(normalized.input.researcherConfirmed,undefined);assert.equal(normalized.researcherConfirmed,undefined);assert.equal(normalized.reconcileHypotheses,undefined);assert.equal(normalized.baseResultVersion,0);
 data.input.metrics[0].value=0;data.input.metrics[0].status='measured';assert.equal(validateMeasurementDraft('result-EXP1',data).input.metrics[0].value,0);
 const batch=validateMeasurementDraft('batch',{rows:[{experimentId:'EXP1',...data,reviewed:{researcherConfirmed:true}}],selected:['EXP1'],fileId:'RAW1',sheet:'Measurements',defaultReason:''});assert.equal(batch.rows[0].reviewed,undefined);assert.equal(batch.rows[0].reconcileHypotheses,undefined);
 assert.equal(validateMeasurementDraft('batch',null),null);
});
test('drafts reject malformed fields, foreign selections, duplicate entries and oversized inputs',()=>{
 const row={experimentId:'EXP1',input:input(),reason:''},data={rows:[row],selected:['EXP1'],fileId:'RAW1',sheet:'',defaultReason:''};
 for(const invalid of [{...data,rows:[row,row]},{...data,selected:['FOREIGN']},{...data,rows:[{...row,input:{...input(),metrics:[{...input().metrics[0],value:Infinity}]}}]},{...data,rows:[{...row,input:{...input(),summary:'x'.repeat(3001)}}]}])assert.throws(()=>validateMeasurementDraft('batch',invalid));
 assert.throws(()=>validateMeasurementDraft('../other',null));
});
