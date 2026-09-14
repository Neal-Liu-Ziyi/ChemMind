import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {previewMeasurementFile} from '../src/services/measurement-file-preview.mjs';

test('one XLSX upload supports subset review, retained edits and retry of an atomically saved batch',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:60000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  const experiments=[1,2,3].map(n=>({id:`EXP-${n}`,candidateId:`CAN-${n}`,hypothesisId:'H1',cycle:0,status:'awaiting-result',approvedAt:'2026-08-01T00:00:00Z',protocol:{designRun:{id:`R${n}`,settings:[{factor:'Factor',value:`A${n}`}]},replicateIndex:1,metrics:[{name:'Conversion',basis:'conversion',unit:'%'}],hypothesisBindings:[{id:'H1',version:1,statement:'Fixture hypothesis'}]}}));
  const contents=await readFile(new URL('../../../tests/fixtures/measurement-workbook.xlsx',import.meta.url)),file={id:'RAW-batch',filename:'batch-results.xlsx',sha256:createHash('sha256').update(contents).digest('hex'),byte_size:contents.length};
  const choice=await previewMeasurementFile({...file,contents},experiments),sheet=await previewMeasurementFile({...file,contents},experiments,{sheet:'Measurements'});
  const contexts=Object.fromEntries(experiments.map(experiment=>[experiment.id,{version:0,contextHash:`context-${experiment.id}`,editable:true,sourceChanged:false,experiment,hypotheses:[{id:'H1',title:'Fixture',statement:'Fixture hypothesis',current_version:1}],files:[],revisions:[]}])) ;
  const state={project:{id:'fixture',name:'Batch result fixture',mode:'research',status:'active'},hypotheses:[],evidence:[],candidates:experiments.map(e=>({id:e.candidateId,cycle:0,status:'approved',sources:[],name:`Batch group ${e.protocol.designRun.id}`,category:'v3-workspace-proposal',hypothesisId:'H1',rationale:'Software fixture only',differentiates:['H1'],factors:{},score:null})),experiments,experimentResults:[]};
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.addInitScript(({contexts,state,choice,sheet,file})=>{for(const [key,value] of Object.entries({'measurement-contexts-fixture':contexts,'experiment-state-fixture':state,'measurement-import-fixture':choice,'measurement-sheet-fixtures':{Measurements:sheet},'measurement-upload-fixture':file}))sessionStorage.setItem(key,JSON.stringify(value));sessionStorage.setItem('measurement-batch-lose-response','1');},{contexts,state,choice,sheet,file});
  const base=`http://127.0.0.1:${server.httpServer.address().port}/v2/`;await page.goto(base+'test-fixtures/research-functions.html?experiments');await page.addStyleTag({url:base+'src/v2/styles.css'});
  const batch=page.getByRole('region',{name:'批量结果录入',exact:true});await batch.getByRole('button',{name:'批量导入结果',exact:true}).click();await batch.getByLabel('上传本批结果表格',{exact:true}).setInputFiles({name:file.filename,mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:contents});
  await batch.getByLabel('本批结果工作表',{exact:true}).selectOption('Measurements');await batch.getByRole('button',{name:'读取本批表格',exact:true}).click();await batch.getByText('3 项已预填。请核对选中项目后统一保存。',{exact:true}).waitFor();
  const cards=batch.locator('.measurement-batch-rows article'),submit=batch.getByRole('button',{name:'统一保存选中结果',exact:true});assert.equal(await cards.count(),3);assert.equal(await submit.isDisabled(),true);
  assert.match(await cards.nth(0).innerText(),/Conversion：29 %/);assert.match(await cards.nth(1).innerText(),/Conversion：0 %/);assert.match(await cards.nth(2).innerText(),/未检出/);
  await batch.getByLabel('待核对项目的默认记录说明',{exact:true}).fill('核对原文件后登记，软件测试。');
  await batch.getByLabel('纳入 S-003',{exact:true}).uncheck();
  const review=async(index)=>{
   await cards.nth(index).getByRole('button',{name:/^(核对本项|重新核对)$/}).click();const panel=batch.getByRole('region',{name:'测量结果与原始文件',exact:true});await panel.waitFor();
   await panel.getByLabel('我确认这些是本项目所标识实验与文件中的实际测量，未知项与有效性限制已保留。',{exact:true}).check();await panel.getByRole('button',{name:'已核对，加入本批待保存',exact:true}).click();await batch.getByText('本项已核对，尚未统一保存。',{exact:true}).waitFor();
  };
  await cards.nth(0).getByRole('button',{name:'核对本项',exact:true}).click();let panel=batch.getByRole('region',{name:'测量结果与原始文件',exact:true});await panel.getByLabel('结果说明',{exact:true}).fill('保留人工说明。');await panel.getByRole('button',{name:'保留修改，返回本批列表',exact:true}).click();
  await review(0);assert.equal(await submit.isDisabled(),true);await review(1);assert.equal(await submit.isEnabled(),true,'An excluded unreviewed entry does not block the chosen subset');
  await page.waitForFunction(()=>{const draft=JSON.parse(sessionStorage.getItem('measurement-draft-fixture')||'{}').batch?.data;return draft?.rows?.[0]?.input?.summary==='保留人工说明。'&&draft.selected.length===2;});
  await batch.getByText('输入草稿已保存，尚不代表登记实测结果。',{exact:true}).waitFor();await page.reload();await page.addStyleTag({url:base+'src/v2/styles.css'});await batch.getByText('已恢复待保存的批量输入，所有项目需重新核对。',{exact:true}).waitFor();assert.equal(await cards.count(),3);assert.equal(await batch.getByLabel('纳入 S-003',{exact:true}).isChecked(),false);assert.equal(await submit.isDisabled(),true);assert.equal(await cards.getByText('已核对 · 新记录',{exact:true}).count(),0);await review(0);await review(1);
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('measurement-request')),null);assert.equal(await page.evaluate(()=>sessionStorage.getItem('measurement-batch-requests')),null);
  await batch.getByLabel('纳入 S-003',{exact:true}).check();assert.equal(await submit.isDisabled(),true);await review(2);
  // Reopening a reviewed entry invalidates its approval even if the researcher
  // returns without changing a value.
  await cards.nth(0).getByRole('button',{name:'重新核对',exact:true}).click();panel=batch.getByRole('region',{name:'测量结果与原始文件',exact:true});assert.equal(await panel.getByLabel('结果说明',{exact:true}).inputValue(),'保留人工说明。');assert.equal(await panel.getByLabel('我确认这些是本项目所标识实验与文件中的实际测量，未知项与有效性限制已保留。',{exact:true}).isChecked(),false);await panel.getByRole('button',{name:'保留修改，返回本批列表',exact:true}).click();assert.equal(await submit.isDisabled(),true);await review(0);
  await batch.scrollIntoViewIfNeeded();await page.screenshot({path:'/tmp/auto-r-measurement-batch-desktop.png'});await page.setViewportSize({width:390,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await cards.nth(0).scrollIntoViewIfNeeded();await page.screenshot({path:'/tmp/auto-r-measurement-batch-mobile.png'});
  await submit.click();await batch.getByRole('alert').filter({hasText:'response lost'}).waitFor();assert.equal(await cards.count(),3);assert.equal(await submit.isEnabled(),true);
  await submit.click();await batch.getByText('3 项已核对结果已统一保存。',{exact:true}).waitFor();assert.equal(await cards.count(),0);
  const requests=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('measurement-batch-requests')));assert.equal(requests.length,2);assert.equal(requests[0],requests[1]);const body=JSON.parse(requests[0]);assert.equal(body.entries.length,3);assert.ok(body.entries.every(e=>e.researcherConfirmed===true));assert.equal(body.entries[0].input.summary,'保留人工说明。');assert.deepEqual(body.entries.map(e=>e.input.metrics[0].value),[29,0,null]);
  const final=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('measurement-contexts-fixture')));assert.ok(Object.values(final).every(c=>c.version===1&&c.revisions.length===1));assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});
