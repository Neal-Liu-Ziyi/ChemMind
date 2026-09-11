import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
test('continuous research exposes finite limits, progress and stop controls in the research panel',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>sessionStorage.setItem('progress-state',JSON.stringify({version:1,state:{stageQuestion:'比较催化剂',status:'awaiting-decision',baseline:{description:'待核对',basis:'unknown',sourceIds:[]},questions:[{id:'Q',text:'如何解释变化？',status:'open',priority:'high',resolution:'',sourceIds:[]}],hypotheses:[],nextAction:null,decisionNote:''},requiresReview:false,effectiveStatus:'awaiting-decision',automation:{enabled:true,canExecute:false,pending:false},context:{contextHash:'CTX',brief:{version:1,fields:{}},formalRecords:{evidence:0,hypotheses:0,experimentResults:0},sourceOptions:[]}})));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html`);await page.getByRole('button',{name:'研究进展',exact:true}).click();const section=page.locator('.research-cycles');await section.getByRole('button',{name:'设置本次上限',exact:true}).click();await section.getByLabel('规划轮数',{exact:true}).fill('2');await section.getByLabel('本次总 token 额度',{exact:true}).fill('20000');await section.getByRole('button',{name:'开始连续推进',exact:true}).click();await section.getByText('推进中 · 1/2',{exact:true}).waitFor();const request=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('research-cycle-request')));assert.equal(request.body.limits.maxRounds,2);assert.equal(request.body.limits.totalTokens,20000);assert.equal(request.body.contextHash,'CTX');assert.equal(await section.getByRole('button',{name:'开始连续推进',exact:true}).isDisabled(),true);
  await section.getByRole('button',{name:'停止本次推进',exact:true}).click();await section.getByText('正在停止 · 1/2',{exact:true}).waitFor();assert.match((await page.evaluate(()=>JSON.parse(sessionStorage.getItem('research-cycle-request')))).url,/CYCLE-fixture\/stop$/);assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await section.screenshot({path:'/tmp/auto-r-continuous-research.png'});
 }finally{await browser?.close();await server.close();}
});
