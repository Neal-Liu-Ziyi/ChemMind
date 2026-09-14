import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
test('record graph distinguishes historical snapshots, planned targets, limited views and source failures',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}});let fail=false,calls=0,lastQuery;
  await page.route('**/api/projects/P/record-graph?*',route=>{calls++;const url=new URL(route.request().url());lastQuery=url.searchParams.get('q');return route.fulfill(fail?{status:409,json:{error:'Sources changed; refresh required.'}}:{json:{snapshot:{id:url.searchParams.get('snapshot')||'new',current:!url.searchParams.has('snapshot'),createdAt:'2026-09-14T00:00:00Z'},counts:{nodes:3,edges:2},nodes:[{entityKey:'hypothesis:H',label:'Reuse hypothesis',entityType:'hypothesis',properties:{}},{entityKey:'reaction:R',label:'Target structure',entityType:'reaction',properties:{recordPurpose:'planned-target'}}],edges:[{source:'reaction:R',target:'hypothesis:H',type:'mentions'}],unavailableSources:[{id:'E',label:'Missing original'}],limited:true,history:[{id:'old',createdAt:'2026-09-13T00:00:00Z',current:false}]}});});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/record-graph.html`);assert.equal(calls,0);await page.getByText('研究记录关系图',{exact:true}).click();await page.getByText(/当前记录快照/).waitFor();
  await page.getByText(/仅为目标，尚无实测结果/).waitFor();await page.getByText(/此快照已排除的失效来源/).waitFor();assert.match(await page.getByRole('list',{name:'已记录关系'}).innerText(),/背景关联/);
  await page.getByLabel('快照历史').selectOption('old');await page.getByText(/历史快照，不能作为当前依据/).waitFor();
  await page.getByLabel('记录名称或编号').fill('Reuse');await page.getByRole('button',{name:'查找关系',exact:true}).click();await page.getByText(/历史快照，不能作为当前依据/).waitFor();assert.equal(lastQuery,'Reuse');
  await page.getByRole('button',{name:'刷新当前关系图',exact:true}).click();await page.getByText(/当前记录快照/).waitFor();
  fail=true;await page.getByRole('button',{name:'刷新当前关系图',exact:true}).click();await page.getByRole('alert').waitFor();assert.equal(await page.getByText(/当前记录快照/).count(),0);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  fail=false;await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/record-graph.html?snapshot=old-answer`);await page.getByText('研究记录关系图',{exact:true}).click();await page.getByText(/历史快照，不能作为当前依据/).waitFor();assert.equal(await page.getByLabel('快照历史').inputValue(),'old-answer');assert.match(await page.getByLabel('快照历史').innerText(),/所引用的快照/);
 }finally{await browser?.close();await server.close();}
});
