import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {previewMeasurementFile} from '../src/services/measurement-file-preview.mjs';
import {documentParserSettings} from '../src/services/document-parser-settings.mjs';
import {validateMeasurementResult,assessMeasurementResult} from '../src/services/measurement-result-policy.mjs';
const enabled=process.env.RUN_MEASUREMENT_WORKBOOK_TESTS==='1';
const protocol={metrics:[{name:'Conversion',basis:'conversion',unit:'%'}],hypothesisBindings:[{id:'H1'}]};
const experiments=[1,2,3].map(i=>({id:`EXP-${i}`,protocol}));
const fixture=fileURLToPath(new URL('../../../tests/fixtures/measurement-workbook.xlsx',import.meta.url));
const variant=fileURLToPath(new URL('../../../tests/helpers/measurement-workbook-variant.py',import.meta.url));
const file=contents=>({id:'RAW-test',filename:'measurement-workbook.xlsx',contents,sha256:createHash('sha256').update(contents).digest('hex')});
const transform=request=>file(execFileSync(documentParserSettings().python,['-I','-B',variant],{input:JSON.stringify({path:fixture,...request}),maxBuffer:2*1024*1024}));
test('XLSX preview preserves typed values, physical rows, provenance and explicit worksheet choice',{skip:!enabled},async()=>{
 const f=file(await readFile(fixture)),selection=await previewMeasurementFile(f,experiments);
 assert.equal(selection.requiresSheetSelection,true);assert.equal(selection.drafts.length,0);assert.equal(selection.sheets.length,4);
 const result=await previewMeasurementFile(f,experiments,{sheet:'Measurements'});
 assert.deepEqual(result.errors,[]);assert.equal(result.formalRecordsWritten,false);
 assert.deepEqual(result.drafts.map(d=>d.rows),[[2],[4],[5]]);
 assert.deepEqual(result.drafts.map(d=>d.input.metrics[0].value),[29,0,null]);
 assert.deepEqual(result.drafts.map(d=>d.input.metrics[0].status),['measured','measured','not-detected']);
 const first=result.drafts[0].input;
 assert.equal(first.metrics[0].limitOfDetection,.1);assert.equal(first.metrics[0].uncertainty,.05);
 assert.equal(first.observedAt,'2026-09-01T10:00:00+10:00');assert.equal(first.sampleId,'S-001');
 assert.equal(first.files[0].sha256,f.sha256);assert.match(first.files[0].locator,/Excel 'Measurements' header 1; rows 2/);
 assert.match(result.warnings.join(' '),/Measurements!D2/);assert.equal(validateMeasurementResult({...first,summary:'Reviewed fixture only.'},protocol).metrics[0].value,29);
 assert.equal(assessMeasurementResult(first,protocol).checks[0].normalizedValue,29);
 const alternative=await previewMeasurementFile(f,experiments,{sheet:'Alternative'});assert.equal(alternative.drafts[0].input.sampleId,'Alternative sample');assert.equal(alternative.drafts[0].input.metrics[0].value,50);
 assert.equal(f.sha256,file(await readFile(fixture)).sha256,'preview leaves original bytes unchanged');
});
test('XLSX formula caches cannot become observations and native dates retain unknown timezone',{skip:!enabled},async()=>{
 const f=file(await readFile(fixture));const formulas=await previewMeasurementFile(f,experiments,{sheet:'Formulas'});
 assert.equal(formulas.drafts.length,0);assert.match(formulas.errors.join(' '),/Formulas!D2.*公式/);
 const dates=await previewMeasurementFile(f,experiments,{sheet:'Dates'});assert.match(dates.warnings.join(' '),/无时区/);
 assert.equal(dates.drafts[0].input.observedAt,'2026-09-01T10:00:00');
 assert.throws(()=>validateMeasurementResult({...dates.drafts[0].input,summary:'Reviewed fixture only.'},protocol),/时区/);
});
test('XLSX fractional units do not double-convert and ambiguous percentage units reject affected experiment',{skip:!enabled},async()=>{
 for(const unit of ['fraction','1','']){
  const f=transform({sheets:{'xl/worksheets/sheet1.xml':{cells:{F2:{value:unit}}}}});
  const result=await previewMeasurementFile(f,experiments,{sheet:'Measurements'});
  if(!unit){assert.equal(result.drafts.some(d=>d.experimentId==='EXP-1'),false);assert.match(result.errors.join(' '),/unit/);assert.equal(result.drafts.length,2);}
  else {const input=result.drafts[0].input;assert.equal(input.metrics[0].value,.29);assert.ok(Math.abs(assessMeasurementResult(input,protocol).checks[0].normalizedValue-29)<1e-10);}
 }
});
test('XLSX percentage scaling follows the applicable format section, not literal or conditional percent signs',{skip:!enabled},async()=>{
 for(const [value,numberFormat,expected] of [[.29,'0.0;0.0%',.29],[-.29,'0.0;0.0%',-29],[.29,'0.0"%"',.29],[.29,'0.0\\%',.29]]){
  const f=transform({sheets:{'xl/worksheets/sheet1.xml':{cells:{D2:{type:'n',value,numberFormat}}}}});
  const result=await previewMeasurementFile(f,experiments,{sheet:'Measurements'});assert.deepEqual(result.errors,[]);assert.equal(result.drafts[0].input.metrics[0].value,expected);
 }
 const conditional=transform({sheets:{'xl/worksheets/sheet1.xml':{cells:{D2:{type:'n',value:.29,numberFormat:'[>1]0.0%;0.0'}}}}});
 const result=await previewMeasurementFile(conditional,experiments,{sheet:'Measurements'});assert.equal(result.drafts.length,2);assert.match(result.errors.join(' '),/条件百分比格式/);
});
test('XLSX never guesses numeric sample identities; hidden rows are disclosed and missing metrics remain visible',{skip:!enabled},async()=>{
 const numeric=transform({sheets:{'xl/worksheets/sheet1.xml':{cells:{B2:{type:'n',value:1}}}}});
 const invalid=await previewMeasurementFile(numeric,experiments,{sheet:'Measurements'});assert.equal(invalid.drafts.length,2);assert.match(invalid.errors.join(' '),/Measurements!B2.*前导零/);
 const hidden=transform({sheets:{'xl/worksheets/sheet1.xml':{hiddenRows:[4]}}});
 const complete=await previewMeasurementFile(hidden,experiments.map(e=>({...e,protocol:{...protocol,metrics:[...protocol.metrics,{name:'Recovery',unit:'%'}]}})),{sheet:'Measurements'});
 assert.equal(complete.drafts.length,3);assert.match(complete.warnings.join(' '),/第 4 行原本隐藏/);
 assert.equal(complete.drafts[0].input.metrics[1].status,'missing');assert.equal(complete.drafts[0].input.metrics[1].value,null);
});
test('XLSX sole visible eligible sheet is selected; hidden alternatives require explicit selection',{skip:!enabled},async()=>{
 const f=transform({hiddenSheets:['Alternative','Formulas','Dates']});const result=await previewMeasurementFile(f,experiments);
 assert.equal(result.requiresSheetSelection,false);assert.equal(result.selectedSheet,'Measurements');
 assert.equal((await previewMeasurementFile(f,experiments,{sheet:'Alternative'})).drafts[0].input.metrics[0].value,50);
 await assert.rejects(previewMeasurementFile(f,experiments,{sheet:'Absent'}),/表头/);
});
test('XLSX merged result cells, macros, archive traversal and changed bytes cannot prefill',{skip:!enabled},async()=>{
 await assert.rejects(previewMeasurementFile(transform({sheets:{'xl/worksheets/sheet1.xml':{merge:'A2:B2'}}}),experiments,{sheet:'Measurements'}),/合并/);
 await assert.rejects(previewMeasurementFile(transform({extraPart:'xl/vbaProject.bin'}),experiments),/宏/);
 await assert.rejects(previewMeasurementFile(transform({extraPart:'../outside'}),experiments),/结构/);
 const f=file(await readFile(fixture));await assert.rejects(previewMeasurementFile({...f,sha256:'a'.repeat(64)},experiments),/不一致/);
});
