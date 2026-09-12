import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {analyzeExperimentBatch} from '../src/services/experiment-batch-policy.mjs';
test('batch statistics and explicit withdrawal/restoration are usable from the main experiment page',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  const approval={id:'A',proposal:{proposalHash:'hash',experiment:{metrics:[{name:'Yield',basis:'isolated-yield',unit:'%'}]}},records:{total:3,experiments:[{experimentId:'E1',runId:'R1',replicate:1},{experimentId:'E2',runId:'R2',replicate:1},{experimentId:'E3',runId:'R2',replicate:2}]}};
  const exps=approval.records.experiments.map(e=>({id:e.experimentId,status:e.experimentId==='E3'?'awaiting-result':'completed',protocol:{designRun:{role:e.runId==='R1'?'baseline':'test'}}}));
  const results=[1,2].map(i=>({id:`RES-${i}`,experiment_id:`E${i}`,current_version:1,provenance:{revisionId:`V${i}`,measurementInput:{sampleId:`S${i}`,recordingMode:'prospective',conditionsMode:'as-approved',actualConditions:'',metrics:[{name:'Yield',method:'Assay',calibration:'Curve v1',analysisVersion:'v1'}]},measurementAnalysis:{checks:[{metricName:'Yield',status:'measured',normalizedValue:i*2,normalizedUnit:'%',normalizedUncertainty:null,normalizedLimit:null,usable:true,flags:[]}]}}}));
  const detail={stateHash:'state',analysisId:'SUMMARY-1',editable:true,report:analyzeExperimentBatch(approval,exps,results),experiments:approval.records.experiments.map((e,i)=>({...e,status:exps[i].status})),events:[]};
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(({detail})=>{sessionStorage.setItem('experiment-state-fixture',JSON.stringify({project:{id:'fixture',name:'Batch fixture',mode:'research',status:'active'},hypotheses:[],evidence:[],candidates:[],experiments:[]}));sessionStorage.setItem('experiment-batches-fixture',JSON.stringify([{id:'A',objective:'Test batch',version:1,planned:3}]));sessionStorage.setItem('experiment-batch-detail-fixture',JSON.stringify(detail));},{detail});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html?experiments`);await page.getByText('Test batch · v1',{exact:true}).click();const panel=page.locator('.experiment-batch-panel');await panel.getByRole('table',{name:'重复结果汇总'}).waitFor();assert.match(await panel.innerText(),/2 个百分点/);
  await panel.getByText('重复与不确定性',{exact:true}).click();await panel.getByText('至少一组不足两条有效数值。',{exact:true}).waitFor();await panel.getByText('本次比较未覆盖全部计划重复或统一测量口径。',{exact:true}).waitFor();assert.match(await panel.locator('.comparison-uncertainty').innerText(),/1\/2/);
  await panel.getByLabel('R2 · 重复 2',{exact:true}).check();await panel.getByLabel('试验状态原因',{exact:true}).fill('This selected trial was not performed.');assert.equal(await panel.getByRole('button',{name:'确认变更状态'}).isDisabled(),true);await panel.getByLabel('我确认选中试验尚未执行。',{exact:true}).check();await panel.getByRole('button',{name:'确认变更状态'}).click();await panel.getByText('已记录 2 / 3 · 待反馈 0 · 已撤回 1',{exact:true}).waitFor();
  await panel.getByLabel('试验状态操作',{exact:true}).selectOption('reinstate');await panel.getByLabel('R2 · 重复 2',{exact:true}).check();await panel.getByLabel('试验状态原因',{exact:true}).fill('Restore the original record for result entry.');await panel.getByLabel('我已核对原方案，恢复这些记录以登记结果。',{exact:true}).check();await panel.getByRole('button',{name:'确认变更状态'}).click();await panel.getByText('已记录 2 / 3 · 待反馈 1 · 已撤回 0',{exact:true}).waitFor();
  assert.equal((await page.evaluate(()=>JSON.parse(sessionStorage.getItem('batch-control-request')))).operation,'reinstate');assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await panel.screenshot({path:'/tmp/auto-r-batch-analysis.png'});
 }finally{await browser?.close();await server.close();}
});
