import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
test('source-reading actions expose exact excerpts and their own page links on mobile',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>sessionStorage.setItem('research-action-fixture',JSON.stringify([{id:'READ',kind:'read-source',state:'completed',resultCurrent:true,created_at:'2026-09-12T00:00:00Z',result:{entryContext:{status:'completed',included:1},summary:'已定位 1 篇来源的 2 个原文片段。',requiredInputs:'核查实验归属与适用条件',gaps:[{code:'semantic-review-pending',detail:'原文定位不等于科学核验。'}],checks:[{sourceId:'S1',label:'Catalyst study',url:'/api/projects/fixture/literature/D/file#page=2',pages:[2],metrics:[],excerpts:[{chunkId:'C1',pages:[2],text:'Catalyst activity was retained.'},{chunkId:'C2',pages:[3],graphContext:{version:'fixture'},text:'However, activity decreased with water.'}]}]}}])));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html`);await page.getByRole('button',{name:'研究进展',exact:true}).click();const region=page.getByRole('region',{name:'研究行动结果'});await region.getByText(/来源补读 · 行动已完成/).click();await region.getByText('已取得原文片段',{exact:true}).click();await region.getByText('However, activity decreased with water.',{exact:true}).waitFor();assert.equal(await region.getByRole('link',{name:'原页 3',exact:true}).getAttribute('href'),'/api/projects/fixture/literature/D/file#page=3');assert.equal(await region.getByText('暂无可核查的指标字段',{exact:true}).count(),0);assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await region.screenshot({path:'/tmp/auto-r-source-reading-action.png'});
  await region.getByText('自动补充关联说明：1。',{exact:true}).waitFor();await region.getByText('此说明对应关联候选条目，不能直接应用于整表。',{exact:true}).waitFor();
 }finally{await browser?.close();await server.close();}
});
