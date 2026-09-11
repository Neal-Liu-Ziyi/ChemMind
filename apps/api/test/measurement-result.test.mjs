import test from 'node:test';
import assert from 'node:assert/strict';
import {validateMeasurementResult,assessMeasurementResult} from '../src/services/measurement-result-policy.mjs';
import {measurementTemplate,parseMeasurementCsv,measurementImportPreview} from '../src/services/measurement-csv.mjs';
import {measurementResultFixture} from '../../../tests/helpers/measurement-result-fixture.mjs';
const protocol={metrics:[{name:'Conversion',basis:'conversion',unit:'%'}],hypothesisBindings:[{id:'H1'}]},file={id:'RAW-test',sha256:'a'.repeat(64)};
test('zero, non-detection, missing and invalid measurements remain distinct',()=>{
 const input=measurementResultFixture(protocol,file);let checked=assessMeasurementResult(validateMeasurementResult(input,protocol),protocol);assert.equal(checked.checks[0].normalizedValue,0);assert.equal(checked.checks[0].usable,true);
 for(const origin of ['simulation','literature'])assert.throws(()=>validateMeasurementResult({...input,origin},protocol),/项目实测/);
 input.metrics[0]={...input.metrics[0],status:'not-detected',value:null,limitOfDetection:0.2};checked=assessMeasurementResult(input,protocol);assert.equal(checked.checks[0].normalizedValue,null);assert.equal(checked.checks[0].usable,true);
 input.metrics[0].limitOfDetection=null;assert.equal(assessMeasurementResult(input,protocol).checks[0].usable,false);
 input.metrics[0]={...input.metrics[0],status:'measured',value:0.29,unit:'fraction'};checked=assessMeasurementResult(input,protocol);assert.ok(Math.abs(checked.checks[0].normalizedValue-29)<1e-10);assert.equal(checked.checks[0].rawValue,0.29);
 input.metrics[0].validity='invalid';input.impacts[0]={hypothesisId:'H1',effect:'contradicted',metricNames:['Conversion'],reason:'Claimed failure'};assert.throws(()=>assessMeasurementResult(input,protocol),/无效/);
 input.metrics[0].status='missing';assert.throws(()=>validateMeasurementResult(input,protocol),/空值/);
});
test('CSV templates preserve identities, quoted fields and ND without turning blanks into zero',()=>{
 const experiment={id:'EXP-1',protocol};const template=measurementTemplate([experiment]);const rows=parseMeasurementCsv(template);assert.equal(rows[0].experiment_id,'EXP-1');assert.equal(rows[0].value,'');
 rows[0]={...rows[0],sample_id:'SAMPLE-1',value:'ND',status:'',validity:'valid',limit_of_detection:'0.1',method:'assay',calibration:'reviewed',observed_at:'2026-09-01T01:00:00Z'};
 const preview=measurementImportPreview(rows,[experiment],file);assert.equal(preview.drafts[0].input.metrics[0].status,'not-detected');assert.equal(preview.drafts[0].input.metrics[0].value,null);assert.equal(preview.formalRecordsWritten,false);
 const duplicate=measurementImportPreview([...rows,{...rows[0],row:3}],[experiment],file);assert.equal(duplicate.drafts.length,0);assert.match(duplicate.errors[0],/重复/);
 assert.throws(()=>parseMeasurementCsv('experiment_id,sample_id,metric_name,value,unit,observed_at\n"unclosed'),/未闭合/);
});
