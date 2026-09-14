import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {measurementResultFixture} from '../../../tests/helpers/measurement-result-fixture.mjs';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {previewMeasurementFile} from '../src/services/measurement-file-preview.mjs';
test('experiment results prefill for review, distinguish zero and ND, and retain corrections',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  const experiment={id:'EXP-1',candidateId:'CAN-1',hypothesisId:'H1',cycle:0,status:'awaiting-result',approvedAt:'2026-08-01T00:00:00Z',informationCutoff:'2026-08-01T00:00:00Z',protocol:{designRun:{id:'R1',settings:[{factor:'Factor',value:'A'}]},replicateIndex:1,metrics:[{name:'Conversion',basis:'conversion',unit:'%'}],hypothesisBindings:[{id:'H1',version:1,statement:'A testable explanation.'}]}};
  const file={id:'RAW-1',filename:'instrument.csv',sha256:'a'.repeat(64),byte_size:100};
  const context={version:0,contextHash:'measurement-context-0',editable:true,sourceChanged:false,experiment,hypotheses:[{id:'H1',title:'Test hypothesis',statement:'A testable explanation.',current_version:1}],files:[file],revisions:[]};
  const candidate={id:'CAN-1',cycle:0,status:'approved',createdAt:experiment.approvedAt,informationCutoff:experiment.approvedAt,sources:[],name:'Test measurement',category:'v3-workspace-proposal',hypothesisId:'H1',rationale:'Synthetic fixture',expectedOutcome:'Observe the measurement',differentiates:['H1'],factors:{},score:null};
  const state={project:{id:'fixture',name:'Measurement fixture',mode:'research',status:'active'},hypotheses:[],evidence:[],candidates:[candidate],experiments:[experiment],experimentResults:[]};
  const imported=measurementResultFixture(experiment.protocol,file);imported.summary='';
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(({context,state,imported})=>{sessionStorage.setItem('measurement-context-fixture',JSON.stringify(context));sessionStorage.setItem('experiment-state-fixture',JSON.stringify(state));sessionStorage.setItem('measurement-import-fixture',JSON.stringify({drafts:[{experimentId:'EXP-1',input:imported}],errors:[],formalRecordsWritten:false}));},{context,state,imported});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html?experiments`);await page.getByRole('button',{name:'录入结果',exact:true}).click();const panel=page.getByRole('region',{name:'测量结果与原始文件'});await panel.waitFor();
  await panel.getByRole('button',{name:'从表格预填',exact:true}).click();await panel.getByText('已按实验身份预填表格数据，请核对后确认；尚未登记结果。',{exact:true}).waitFor();assert.equal(await panel.getByLabel('实测值',{exact:true}).inputValue(),'0');assert.match(await panel.innerText(),/尚未登记结果/);
  await panel.getByLabel('测量状态',{exact:true}).selectOption('not-detected');assert.equal(await panel.getByLabel('实测值',{exact:true}).inputValue(),'');assert.equal(await panel.getByLabel('实测值',{exact:true}).isDisabled(),true);await panel.getByLabel('检出限（实际单位）',{exact:true}).fill('0.2');await panel.getByLabel('结果说明',{exact:true}).fill('未检出，保留检出限与测量范围。');await panel.getByLabel('记录或纠正说明',{exact:true}).fill('核对原始文件后记录。');
  const confirm=panel.getByLabel('我确认这些是本项目所标识实验与文件中的实际测量，未知项与有效性限制已保留。',{exact:true});
  const submit=panel.getByRole('button',{name:'记录审阅后的结果版本',exact:true});
  // All other inputs, original-file binding and confirmation are complete.
  // Change only origin to isolate this gate from ordinary missing fields.
  await confirm.check();assert.equal(await submit.isEnabled(),true);
  await page.waitForFunction(()=>JSON.parse(sessionStorage.getItem('measurement-draft-fixture')||'{}')['result-EXP-1']?.data?.reason==='核对原始文件后记录。');
  await panel.getByText('输入草稿已保存，尚不代表登记实测结果。',{exact:true}).waitFor();await page.reload();await page.getByRole('button',{name:'录入结果',exact:true}).click();
  await panel.getByText('已恢复保存的输入；登记前请重新核对并确认。',{exact:true}).waitFor();assert.equal(await panel.getByLabel('测量状态',{exact:true}).inputValue(),'not-detected');assert.equal(await panel.getByLabel('检出限（实际单位）',{exact:true}).inputValue(),'0.2');assert.equal(await panel.getByLabel('结果说明',{exact:true}).inputValue(),'未检出，保留检出限与测量范围。');assert.equal(await confirm.isChecked(),false);assert.equal(await submit.isDisabled(),true);
  for(const origin of ['simulation','literature','unconfirmed']){
   await panel.getByLabel('数据来源',{exact:true}).selectOption(origin);await confirm.check();
   assert.equal(await submit.isDisabled(),true,`${origin} cannot be registered as a project observation`);
   const snapshot=await page.evaluate(()=>({request:sessionStorage.getItem('measurement-request'),context:JSON.parse(sessionStorage.getItem('measurement-context-fixture'))}));
   assert.equal(snapshot.request,null);assert.equal(snapshot.context.version,0);assert.deepEqual(snapshot.context.revisions,[]);
  }
  await panel.getByLabel('数据来源',{exact:true}).selectOption('project-experiment');await confirm.check();assert.equal(await submit.isEnabled(),true);
  await submit.click();await panel.getByText('已记录审阅后的结果版本。',{exact:true}).waitFor();
  await panel.getByLabel('测量状态',{exact:true}).selectOption('measured');await panel.getByLabel('实测值',{exact:true}).fill('0');await panel.getByLabel('测量有效性判断',{exact:true}).selectOption('invalid');await panel.getByLabel('假设影响',{exact:true}).selectOption('contradicted');await panel.getByLabel('记录或纠正说明',{exact:true}).fill('校准无效，纠正先前录入。');await confirm.check();await panel.getByRole('button',{name:'记录审阅后的结果版本',exact:true}).click();await panel.getByRole('alert').filter({hasText:'无效'}).waitFor();
  assert.equal((await page.evaluate(()=>JSON.parse(sessionStorage.getItem('measurement-context-fixture')))).version,1);
  await panel.getByLabel('假设影响',{exact:true}).selectOption('inconclusive');await confirm.check();await panel.getByRole('button',{name:'记录审阅后的结果版本',exact:true}).click();await panel.getByText('已记录审阅后的结果版本。',{exact:true}).waitFor();const final=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('measurement-context-fixture')));assert.equal(final.version,2);assert.equal(final.revisions[1].input.metrics[0].status,'not-detected');assert.equal(final.revisions[1].input.metrics[0].value,null);assert.equal(final.revisions[0].input.metrics[0].value,0);assert.equal(final.revisions[0].analysis.primaryOutcome,'inconclusive');assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'/tmp/auto-r-measurement-result.png'});

  await panel.getByLabel('样品身份',{exact:true}).fill('LOCAL-A');
  await page.waitForFunction(()=>JSON.parse(sessionStorage.getItem('measurement-draft-fixture')||'{}')['result-EXP-1']?.data?.input?.sampleId==='LOCAL-A');
  await page.evaluate(()=>{const all=JSON.parse(sessionStorage.getItem('measurement-draft-fixture'));all['result-EXP-1'].version++;all['result-EXP-1'].data.input.sampleId='OTHER-TAB';sessionStorage.setItem('measurement-draft-fixture',JSON.stringify(all));});
  await panel.getByLabel('样品身份',{exact:true}).fill('LOCAL-B');await panel.getByRole('alert').filter({hasText:'其他页面已更新此草稿'}).waitFor();assert.equal(await panel.getByLabel('样品身份',{exact:true}).inputValue(),'LOCAL-B');
  assert.equal(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('measurement-draft-fixture'))['result-EXP-1'].data.input.sampleId),'OTHER-TAB');
  await panel.getByRole('button',{name:'用最新草稿替换本页输入',exact:true}).click();await page.waitForFunction(()=>document.querySelector('[aria-label="样品身份"]')?.value==='OTHER-TAB');assert.equal(await confirm.isChecked(),false);
  await panel.getByRole('button',{name:'清空待保存输入草稿',exact:true}).click();await page.waitForFunction(()=>JSON.parse(sessionStorage.getItem('measurement-draft-fixture'))['result-EXP-1'].data===null);assert.equal((await page.evaluate(()=>JSON.parse(sessionStorage.getItem('measurement-context-fixture')))).version,2,'Clearing a draft does not delete recorded results');
 }finally{await browser?.close();await server.close();}
});
test('XLSX upload offers worksheet choice and preserves warnings, attachments and explicit result review',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  const experiment={id:'EXP-1',candidateId:'CAN-1',hypothesisId:'H1',cycle:0,status:'awaiting-result',approvedAt:'2026-08-01T00:00:00Z',protocol:{designRun:{id:'R1',settings:[]},replicateIndex:1,metrics:[{name:'Conversion',basis:'conversion',unit:'%'}],hypothesisBindings:[{id:'H1',version:1,statement:'Fixture hypothesis'}]}};
  const original={id:'RAW-note',filename:'notes.txt',sha256:'b'.repeat(64),byte_size:10};
  const contents=await readFile(new URL('../../../tests/fixtures/measurement-workbook.xlsx',import.meta.url)),file={id:'RAW-xlsx',filename:'results.xlsx',sha256:createHash('sha256').update(contents).digest('hex'),byte_size:contents.length};
  const all=[experiment,...[2,3].map(n=>({...experiment,id:`EXP-${n}`}))];
  const choice=await previewMeasurementFile({...file,contents},all),sheets={};
  for(const sheet of ['Measurements','Alternative','Formulas','Dates'])sheets[sheet]=await previewMeasurementFile({...file,contents},all,{sheet});
  // A valid group must not hide another group's diagnostic.
  sheets.Measurements.errors.push('另一实验的指标需核对。');
  const context={version:0,contextHash:'measurement-context-0',editable:true,sourceChanged:false,experiment,hypotheses:[{id:'H1',title:'Fixture',statement:'Fixture hypothesis',current_version:1}],files:[original],revisions:[]};
  const state={project:{id:'fixture',name:'XLSX fixture',mode:'research',status:'active'},hypotheses:[],evidence:[],candidates:[{id:'CAN-1',cycle:0,status:'approved',sources:[],name:'XLSX result',category:'v3-workspace-proposal',hypothesisId:'H1',rationale:'Fixture only',differentiates:['H1'],factors:{},score:null}],experiments:[experiment],experimentResults:[]};
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(({context,state,choice,sheets,file})=>{for(const [key,value] of Object.entries({'measurement-context-fixture':context,'experiment-state-fixture':state,'measurement-import-fixture':choice,'measurement-sheet-fixtures':sheets,'measurement-upload-fixture':file}))sessionStorage.setItem(key,JSON.stringify(value));},{context,state,choice,sheets,file});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html?experiments`);await page.getByRole('button',{name:'录入结果',exact:true}).click();const panel=page.getByRole('region',{name:'测量结果与原始文件'});await panel.waitFor();
  await panel.getByLabel('notes.txt',{exact:true}).check();await panel.getByLabel('结果说明',{exact:true}).fill('保留这段人工说明。');
  await panel.getByLabel('上传原始数据',{exact:true}).setInputFiles({name:file.filename,mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:contents});
  const select=panel.getByLabel('结果工作表',{exact:true}),fill=panel.getByRole('button',{name:'从所选工作表预填',exact:true});await select.waitFor();assert.equal(await fill.isDisabled(),true);assert.equal(await page.evaluate(()=>sessionStorage.getItem('measurement-request')),null);
  await select.selectOption('Measurements');await fill.click();await panel.getByLabel('样品身份',{exact:true}).filter({visible:true}).waitFor();await page.waitForFunction(()=>document.querySelector('[aria-label="样品身份"]')?.value==='S-001');
  assert.equal(await panel.getByLabel('实测值',{exact:true}).inputValue(),'29');assert.equal(await panel.getByLabel('结果说明',{exact:true}).inputValue(),'保留这段人工说明。');assert.equal(await panel.getByLabel('notes.txt',{exact:true}).isChecked(),true);await panel.getByRole('alert').filter({hasText:'另一实验'}).waitFor();assert.match(await panel.innerText(),/Measurements!D2/);
  const confirm=panel.getByLabel('我确认这些是本项目所标识实验与文件中的实际测量，未知项与有效性限制已保留。',{exact:true}),submit=panel.getByRole('button',{name:'记录审阅后的结果版本',exact:true});
  await panel.getByLabel('记录或纠正说明',{exact:true}).fill('核对软件测试文件。');await confirm.check();
  await select.selectOption('Alternative');await fill.click();await page.waitForFunction(()=>document.querySelector('[aria-label="样品身份"]')?.value==='Alternative sample');assert.equal(await confirm.isChecked(),false);assert.equal(await submit.isDisabled(),true);assert.equal(await panel.getByLabel('实测值',{exact:true}).inputValue(),'50');
  await select.selectOption('Formulas');await fill.click();await panel.getByRole('alert').filter({hasText:'公式'}).waitFor();assert.equal(await panel.getByLabel('实测值',{exact:true}).inputValue(),'50');assert.equal(await page.evaluate(()=>sessionStorage.getItem('measurement-request')),null);
  await select.selectOption('Dates');await fill.click();await page.waitForFunction(()=>document.querySelector('[aria-label="观察时间（含时区）"]')?.value==='2026-09-01T10:00:00');assert.match(await panel.innerText(),/无时区/);await confirm.check();await submit.click();await panel.getByRole('alert').filter({hasText:'时区'}).waitFor();assert.equal((await page.evaluate(()=>JSON.parse(sessionStorage.getItem('measurement-context-fixture')))).version,0);
  await panel.getByLabel('观察时间（含时区）',{exact:true}).fill('2026-09-01T10:00:00+10:00');await confirm.check();await submit.click();await panel.getByText('已记录审阅后的结果版本。',{exact:true}).waitFor();
  const final=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('measurement-context-fixture')));assert.equal(final.version,1);assert.deepEqual(final.revisions[0].input.files.map(f=>f.fileId),['RAW-note','RAW-xlsx']);assert.match(final.revisions[0].input.files[1].locator,/Excel 'Dates'/);assert.equal(final.revisions[0].input.metrics[0].value,29);assert.deepEqual(errors,[]);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'/tmp/auto-r-measurement-xlsx.png'});
 }finally{await browser?.close();await server.close();}
});
