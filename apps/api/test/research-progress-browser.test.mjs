import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
test('research workspace edits and reloads a two-hypothesis plan without creating observed results',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1200,height:900}});
  page.on('pageerror',error=>console.error(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html`);
  await page.getByRole('button',{name:'研究进展',exact:true}).click();
  await page.getByLabel('当前阶段要解决的问题',{exact:true}).fill('区分反应转化不足和后处理损失');
  await page.getByLabel('研究状态选择',{exact:true}).selectOption('awaiting-data');
  await page.getByRole('button',{name:'添加问题',exact:true}).click();await page.getByLabel('问题 1',{exact:true}).fill('是否已有可比较的测量基线？');
  await page.getByRole('button',{name:'添加工作假设',exact:true}).click();await page.getByLabel('假设内容',{exact:true}).fill('转化可能不充分');
  await page.getByRole('button',{name:'添加工作假设',exact:true}).click();await page.getByLabel('假设内容',{exact:true}).nth(1).fill('后处理可能损失产物');
  await page.getByRole('button',{name:'起草下一步',exact:true}).click();await page.getByLabel('行动类型',{exact:true}).selectOption('measurement-check');
  await page.getByLabel('行动准备状态',{exact:true}).selectOption('awaiting-input');
  await page.getByLabel('为什么现在做',{exact:true}).fill('目前没有可比较的基线数据');
  await page.getByLabel('所需输入',{exact:true}).fill('测量方法及其原始记录');
  await page.getByLabel('什么结果会改变判断',{exact:true}).fill('在测量口径确认前不选择解释');
  await page.getByLabel('本次保存原因',{exact:true}).fill('建立待检验计划');await page.getByRole('button',{name:'保存研究计划',exact:true}).click();
  await page.getByText('研究计划已保存，未执行实验。',{exact:true}).waitFor();
  const saved=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('progress-request')));
  assert.equal(saved.expectedVersion,0);assert.equal(saved.state.baseline.basis,'unknown');assert.equal(saved.state.hypotheses.length,2);assert.equal(saved.state.nextAction.status,'awaiting-input');
  await page.reload();await page.getByRole('button',{name:'研究进展',exact:true}).click();await page.getByLabel('当前阶段要解决的问题',{exact:true}).waitFor({timeout:5000}).catch(async error=>{console.error(await page.locator('body').innerText());throw error;});
  assert.equal(await page.getByLabel('当前阶段要解决的问题',{exact:true}).inputValue(),'区分反应转化不足和后处理损失');
  await page.getByLabel('当前阶段要解决的问题',{exact:true}).fill('正在编辑的手动纠正');
  await page.evaluate(()=>{const p=JSON.parse(sessionStorage.getItem('progress-state'));p.version++;p.automation={enabled:true,updatedAt:new Date().toISOString(),overrides:['stageQuestion'],proposal:{...p.state,status:'awaiting-decision',decisionNote:'新增记录已自动整理',nextAction:{...p.state.nextAction,kind:'analyze-data',rationale:'核查新增结果'}}};sessionStorage.setItem('progress-external-update',JSON.stringify(p));});
  await page.getByText('新增记录已自动整理',{exact:true}).waitFor({timeout:12000});
  assert.equal(await page.getByLabel('当前阶段要解决的问题',{exact:true}).inputValue(),'正在编辑的手动纠正');
  await page.getByText('编辑期间已有新版本。你的草稿仍然保留，请核对新版本后再保存。',{exact:true}).waitFor();
  await page.setViewportSize({width:390,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const bounds=await page.locator('.chat-side-panel').boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=390&&bounds.width>=320);
  await page.screenshot({path:'/tmp/auto-r-research-progress.png'});
 }finally{await browser?.close();await server.close();}
});
