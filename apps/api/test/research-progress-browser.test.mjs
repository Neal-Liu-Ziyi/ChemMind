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
  await page.getByText('修改已保存，下一步建议已同步更新。',{exact:true}).waitFor();
  const saved=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('progress-request')));
  assert.equal(saved.expectedVersion,0);assert.equal(saved.state.baseline.basis,'unknown');assert.equal(saved.state.hypotheses.length,2);assert.equal(saved.state.nextAction.status,'awaiting-input');
  await page.reload();await page.getByRole('button',{name:'研究进展',exact:true}).click();await page.getByLabel('当前阶段要解决的问题',{exact:true}).waitFor({timeout:5000}).catch(async error=>{console.error(await page.locator('body').innerText());throw error;});
  assert.equal(await page.getByLabel('当前阶段要解决的问题',{exact:true}).inputValue(),'区分反应转化不足和后处理损失');
  await page.getByRole('button',{name:'添加工作假设',exact:true}).click();
  await page.getByLabel('当前阶段要解决的问题',{exact:true}).fill('正在编辑的手动纠正');
  await page.evaluate(()=>{const p=JSON.parse(sessionStorage.getItem('progress-state'));p.version++;p.automation={enabled:true,updatedAt:new Date().toISOString(),overrides:['stageQuestion'],proposal:{...p.state,status:'awaiting-decision',decisionNote:'新增记录已自动整理',nextAction:{...p.state.nextAction,kind:'analyze-data',rationale:'核查新增结果'}}};sessionStorage.setItem('progress-external-update',JSON.stringify(p));});
  await page.getByText('新增记录已自动整理',{exact:true}).waitFor({timeout:12000});
  assert.equal(await page.getByLabel('当前阶段要解决的问题',{exact:true}).inputValue(),'正在编辑的手动纠正');
  await page.getByText('编辑期间已有新版本。你的草稿仍然保留，请核对新版本后再保存。',{exact:true}).waitFor();
  await page.reload();await page.getByRole('button',{name:'研究进展',exact:true}).click();
  assert.equal(await page.getByLabel('当前阶段要解决的问题',{exact:true}).inputValue(),'正在编辑的手动纠正');
  assert.equal(await page.getByLabel('假设内容',{exact:true}).count(),3);
  await page.setViewportSize({width:390,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const bounds=await page.locator('.chat-side-panel').boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=390&&bounds.width>=320);
  await page.screenshot({path:'/tmp/auto-r-research-progress.png'});
 }finally{await browser?.close();await server.close();}
});
test('automatic progress explains literature candidates without presenting them as project measurements',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage();
  await page.addInitScript(()=>{const source={id:'literature-entry:LEX:hash:v0',kind:'literature-entry',basis:'literature',label:'Source table: isolated yield 95%',url:'/api/projects/fixture/literature/D/file#page=2'},state={stageQuestion:'核查收率口径',status:'awaiting-decision',baseline:{description:'No observed baseline.',basis:'unknown',sourceIds:[]},questions:[{id:'Q',text:'指标是否可比？',status:'open',priority:'high',resolution:'',sourceIds:[source.id]}],hypotheses:[],nextAction:{id:'A',kind:'measurement-check',status:'proposed',questionIds:['Q'],rationale:'核查文献候选的测量口径',requiredInputs:'原页与定量记录',decisionRule:'口径一致后再比较',sourceIds:[source.id]},decisionNote:'文献不能替代项目实测。'};sessionStorage.setItem('progress-state',JSON.stringify({version:1,state,requiresReview:false,effectiveStatus:state.status,outcomeEvaluation:{question:{resolvedAfter:0,openAfter:1},learning:{newResultCount:1,newEvidenceCount:1},execution:{completedActionCount:1,staleActionCount:0},researcherBaseline:{provided:false}},automation:{enabled:true,proposal:state,overrides:[]},context:{contextHash:'hash',brief:{version:1,fields:{}},formalRecords:{evidence:0,hypotheses:0,experimentResults:0},sourceOptions:[source],literatureEntries:{totalCandidates:1,included:1,omitted:0}}}));});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html`);await page.getByRole('button',{name:'研究进展',exact:true}).click();const automatic=page.getByRole('region',{name:'自动研究进展'});await automatic.waitFor();await page.getByText('研究周期成果快照',{exact:true}).click();assert.match(await page.locator('body').innerText(),/新增结果 1/);assert.match(await page.locator('body').innerText(),/未提供研究人员基线/);assert.match(await page.locator('body').innerText(),/已纳入 1 个相关文献条目候选/);assert.match(await page.locator('body').innerText(),/不是项目实测数据/);await automatic.locator('summary').filter({hasText:'本次更新依据'}).click();assert.match(await automatic.innerText(),/文献候选，适用性待核查/);assert.match(await automatic.getByRole('link').getAttribute('href'),/file#page=2$/);await page.setViewportSize({width:390,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'/tmp/auto-r-literature-progress.png'});
 }finally{await browser?.close();await server.close();}
});
