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
test('CSV source locations retain blank and multiline physical rows; extra headers cannot replace provenance',()=>{
 const csv='experiment_id,sample_id,metric_name,value,unit,observed_at,comment,row,source\r\n\r\nEXP-1,S1,Conversion,0,%,2026-09-01T01:00:00Z,"line one\r\nline two",999,fake\r\n\r\nEXP-2,S2,Conversion,ND,%,2026-09-01T01:00:00Z,,,\r\n';
 const rows=parseMeasurementCsv(csv);assert.deepEqual(rows.map(r=>r.row),[3,6]);assert.equal(rows[0].source,null);assert.match(rows[0].comment,/line one\r\nline two/);assert.deepEqual(rows[0].unmappedColumns,['row','source']);
 const result=measurementImportPreview(rows,[{id:'EXP-1',protocol},{id:'EXP-2',protocol}],file);
 assert.equal(result.drafts[0].input.files[0].locator,'CSV rows 3');assert.equal(result.drafts[1].input.files[0].locator,'CSV rows 6');
 assert.equal(result.drafts[0].input.metrics[0].value,0);assert.equal(result.drafts[1].input.metrics[0].value,null);
});
test('CSV templates preserve identities, quoted fields and ND without turning blanks into zero',()=>{
 const experiment={id:'EXP-1',protocol};const template=measurementTemplate([experiment]);const rows=parseMeasurementCsv(template);assert.equal(rows[0].experiment_id,'EXP-1');assert.equal(rows[0].value,'');
 rows[0]={...rows[0],sample_id:'SAMPLE-1',value:'ND',status:'',validity:'valid',limit_of_detection:'0.1',method:'assay',calibration:'reviewed',observed_at:'2026-09-01T01:00:00Z'};
 const preview=measurementImportPreview(rows,[experiment],file);assert.equal(preview.drafts[0].input.metrics[0].status,'not-detected');assert.equal(preview.drafts[0].input.metrics[0].value,null);assert.equal(preview.formalRecordsWritten,false);
 const duplicate=measurementImportPreview([...rows,{...rows[0],row:3}],[experiment],file);assert.equal(duplicate.drafts.length,0);assert.match(duplicate.errors[0],/重复/);
 assert.throws(()=>parseMeasurementCsv('experiment_id,sample_id,metric_name,value,unit,observed_at\n"unclosed'),/未闭合/);
});
test('invalid table states cannot hide numbers or appear as blank select options',()=>{
 const experiment={id:'EXP-1',protocol},row={...parseMeasurementCsv(measurementTemplate([experiment]))[0],value:'0',status:'measured'};
 for(const patch of [{status:'missing'},{status:'not-detected'},{status:'measured',value:''},{validity:'okay'},{source_origin:'actual'},{recording_mode:'past'},{conditions_mode:'same'}]){
  const result=measurementImportPreview([{...row,...patch}],[experiment],file);assert.equal(result.drafts.length,0);assert.equal(result.errors.length,1);
 }
});
