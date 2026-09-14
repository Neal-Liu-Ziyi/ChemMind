import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
test('project result citations show historical values, methods and original files without paper labels',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>sessionStorage.setItem('citation-fixture',JSON.stringify({id:'S13',title:'样品 A',kind:'project-result',resultId:'RES1',resultVersion:1,url:'/api/projects/fixture/measurement-results/EXP1'})));
  let sourceMissing=false;
  await page.route('**/api/**',route=>route.fulfill({json:{context:'Recorded normalized value: 20 %.',quotes:[{quote:'normalized value: 20 %',claim:'仍需检验竞争解释',conditions:'仅为这次测量',pages:[],regions:[]}],regions:[],precision:'exact-excerpt',resultStatus:{current:false,recordCurrent:sourceMissing,sourceAvailable:sourceMissing?false:null,currentVersion:sourceMissing?1:2,citedVersion:1},measurement:{input:{sampleId:'样品 A',recordingMode:'historical-replay',summary:'历史测量备注',conditionsMode:'as-approved',metrics:[{name:'conversion',method:'定量方法 A',calibration:'校准记录 A'}],files:[{fileId:'RAW1',locator:'第 2 行'}]},analysis:{checks:[{metricName:'conversion',status:'measured',rawValue:0.2,rawUnit:'fraction',normalizedValue:20,normalizedUnit:'%',usable:true}]}}}}));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/citation-evidence.html`);await page.getByRole('button',{name:'项目结果 1 · 版本 1',exact:true}).first().click();
  await page.getByText('引用版本 1 · 历史记录；当前版本 2',{exact:true}).waitFor();await page.getByText('记录值：0.2 fraction',{exact:true}).waitFor();await page.getByText('统一口径值：20 %',{exact:true}).waitFor();await page.getByText('方法：定量方法 A',{exact:true}).waitFor();
  assert.equal(await page.getByRole('link',{name:'原始文件 1',exact:true}).getAttribute('href'),'/api/projects/fixture/experiment-raw-files/RAW1');assert.equal(await page.getByRole('button',{name:/定位到原页|查看原页/}).count(),0);assert.equal(await page.getByRole('button',{name:/文献 1/}).count(),0);assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'/tmp/auto-r-project-result-citation.png'});
  sourceMissing=true;await page.reload();await page.getByRole('button',{name:'项目结果 1 · 版本 1',exact:true}).first().click();await page.getByText('引用版本 1 · 记录版本未变，原始来源不可用或已有变化。',{exact:true}).waitFor();await page.getByText('记录值：0.2 fraction',{exact:true}).waitFor();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.evaluate(()=>sessionStorage.setItem('citation-text-fixture','旧标签 `[S2]` 和代码示例 `` `[S99]` `` 仅用于说明；当前记录 [S13]。'));await page.reload();
  assert.equal(await page.getByRole('button',{name:'项目结果 1 · 版本 1',exact:true}).count(),1);assert.deepEqual(await page.locator('code').allTextContents(),['[S2]','`[S99]`']);
 }finally{await browser?.close();await server.close();}
});
