import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
test('structure citations retain recorded roles, original evidence and historical status without fake paper pages',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>sessionStorage.setItem('citation-fixture',JSON.stringify({id:'S13',title:'Ethanol record',kind:'project-structure',url:'/v2/reactions?projectId=fixture',canonicalSmiles:'CCO'})));
  let sourceMissing=false;
  await page.route('**/api/**',route=>route.fulfill({json:{context:'Recorded component: ethanol.',quotes:[],regions:[],precision:'saved-context',structureRecord:{current:false,recordCurrent:sourceMissing,sourceAvailable:sourceMissing?false:null,canonicalSmiles:'CCO',role:'product',evidenceBasis:'reported',sourceSummary:'Synthetic original record.',sourceSummaryTruncated:false,svg:null}}}));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/citation-evidence.html`);await page.getByRole('button',{name:'结构记录 1',exact:true}).first().click();await page.getByText('历史结构记录；当前依据已变化。',{exact:true}).waitFor();await page.getByText('记录角色：product',{exact:true}).waitFor();await page.getByText('Synthetic original record.',{exact:true}).waitFor();await page.getByText('这是已记录结构，不是本次预测出的反应产物。',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:/定位到原页|查看原页/}).count(),0);assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'/tmp/auto-r-structure-citation.png'});
  sourceMissing=true;await page.reload();await page.getByRole('button',{name:'结构记录 1',exact:true}).first().click();await page.getByText('记录版本未变，但上游来源不可用或已有变化。',{exact:true}).waitFor();await page.getByText('Synthetic original record.',{exact:true}).waitFor();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }finally{await browser?.close();await server.close();}
});
