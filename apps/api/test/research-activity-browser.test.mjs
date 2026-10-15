import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
test('activity renders legacy query totals and one-time continuation submits explicit consent',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});let browser;
 try{
  await server.listen();browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});
  const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const activity={id:'J',message:'查看文献调研过程',state:'completed',sessionId:'S',createdAt:'2026-10-11T00:00:00Z',statistics:{candidates:245,acquired:12,pages:186},modelCallCount:0,elapsedMs:12000};
  await page.route('**/api/projects/P/activities',route=>route.fulfill({json:{activities:[activity],counts:{completed:1},legacyRunCount:0}}));
  await page.route('**/api/projects/P/activities/J',route=>route.fulfill({json:{activity,historyAvailable:true,warnings:[],events:[{sequence:1,type:'phase',phase:'searching',attempt:1,createdAt:activity.createdAt,details:{queries:['catalyst evidence']}},{sequence:2,type:'checkpoint',phase:'writing',attempt:1,createdAt:activity.createdAt,details:{queries:12,candidates:245}},{sequence:3,type:'checkpoint',phase:'writing',attempt:1,createdAt:activity.createdAt,details:{queryCount:13}}],modelCalls:[],citationGroups:[],citationSummary:{papers:0,pageReferences:0}}}));
  let consent;
  await page.route('**/api/projects/P/chat/jobs/J/budget',route=>{consent=route.request().postDataJSON();return route.fulfill({json:{id:'J',state:'queued'}});});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-activity.html`);
  await page.getByText('catalyst evidence',{exact:true}).waitFor();
  await page.getByText('检索次数：12',{exact:true}).waitFor();await page.getByText('检索次数：13',{exact:true}).waitFor();
  assert.equal(await page.locator('.chat-budget-prompt details').evaluate(el=>el.open),false);
  assert.equal(consent,undefined);
  await Promise.all([page.waitForResponse(response=>response.url().endsWith('/budget')),page.getByRole('button',{name:'继续运行 · 本任务不再询问',exact:true}).click()]);
  assert.deepEqual(consent,{requestId:'LIMIT',continueAutomatically:true});assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});
