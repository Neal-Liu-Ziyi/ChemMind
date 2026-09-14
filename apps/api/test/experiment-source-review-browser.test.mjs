import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
test('source review retains edits on conflict and requires renewed unexecuted confirmation',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});let browser;
 try{
  await server.listen();browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  let state={contextHash:'one',eligible:true,planned:12,reason:'需要核对来源',receipt:null,sources:[{id:'E',title:'Test source',summary:'Synthetic planning note',locator:'fixture:source'}],hypotheses:[]},submitted;
  await page.route('**/experiment-source-reviews/V',async route=>{if(route.request().method()==='POST'){submitted=route.request().postDataJSON();if(submitted.contextHash!==state.contextHash)return route.fulfill({status:409,json:{error:'来源已变化，请刷新并重新核对。'}});state={...state,eligible:false,receipt:{id:'R',createdAt:'2026-09-14T00:00:00Z',reason:submitted.reason,current:true}};}return route.fulfill({json:state});});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/source-review.html`);await page.getByText('补审旧批次来源',{exact:true}).click();
  const save=page.getByRole('button',{name:'保存来源补审',exact:true}),reason=page.getByLabel('来源补审说明',{exact:true}),confirm=page.getByRole('checkbox');
  await reason.fill('保留原实验编号，已逐项审阅当前来源。');assert.equal(await save.isEnabled(),false);await confirm.check();
  state={...state,contextHash:'two'};await save.click();await page.getByRole('alert').waitFor();assert.equal(await reason.inputValue(),'保留原实验编号，已逐项审阅当前来源。');
  await page.getByRole('button',{name:'刷新补审依据',exact:true}).click();assert.equal(await confirm.isChecked(),false);await confirm.check();await save.click();await page.getByRole('status').waitFor();
  assert.equal(submitted.contextHash,'two');assert.equal(submitted.researcherConfirmed,true);assert.equal(submitted.unexecutedConfirmed,true);assert.equal(await save.isEnabled(),false);assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});
