import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';

test('research action results expose source checks, survive reload and support cancellation on mobile', {skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000}, async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{if(!sessionStorage.getItem('research-action-fixture'))sessionStorage.setItem('research-action-fixture',JSON.stringify([
   {id:'ACT-1',kind:'measurement-check',state:'completed',created_at:'2026-09-12T00:00:00Z',result:{summary:'已核查 1 个条目，尚无项目实测结果。',requiredInputs:'定量方法或已有实验结果',gaps:[{code:'measurement-basis-unresolved',detail:'收率口径尚未明确。'}],checks:[{sourceId:'S',label:'原表第 2 页',url:'/api/projects/fixture/literature/D/file#page=2',pages:[2],metrics:[{role:'yield-unspecified',value:'95%'}]}]}},
   {id:'ACT-2',kind:'measurement-check',state:'running',created_at:'2026-09-12T00:01:00Z'}
  ]));});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html`);
  await page.getByRole('button',{name:'研究进展',exact:true}).click();let region=page.getByRole('region',{name:'研究行动结果'});
  await region.getByText('核查已完成',{exact:false}).click();await region.getByText('已核查 1 个条目，尚无项目实测结果。',{exact:true}).waitFor();
  await region.getByText('已检查的来源字段',{exact:true}).click();assert.equal(await region.getByRole('link',{name:'原表第 2 页'}).getAttribute('href'),'/api/projects/fixture/literature/D/file#page=2');assert.match(await region.innerText(),/收率（口径待核查）: 95%/);
  await region.getByText('正在核查',{exact:false}).click();await region.getByRole('button',{name:'取消核查',exact:true}).click();await region.getByText('已取消',{exact:false}).waitFor();
  assert.match((await page.evaluate(()=>JSON.parse(sessionStorage.getItem('research-action-request')))).url,/ACT-2\/cancel$/);
  await page.reload();await page.getByRole('button',{name:'研究进展',exact:true}).click();region=page.getByRole('region',{name:'研究行动结果'});await region.getByText('已取消',{exact:false}).waitFor();
  await region.getByText('核查已完成',{exact:false}).click();assert.equal(await region.getByRole('button',{name:'运行／重试当前资料核查'}).isDisabled(),true);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
  await region.screenshot({path:'/tmp/auto-r-research-actions.png'});
 }finally{await browser?.close();await server.close();}
});
