import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
test('chat exposes real retrieval rounds, unavailable channels and the semantic verification boundary',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>sessionStorage.setItem('hybrid-trace-fixture',JSON.stringify([{used:true,agentic:{plan:{intent:'broad-literature',channels:['lexical','dense'],stopConditions:{maxRounds:3,maxToolCalls:6,maxTokens:6000}},rounds:[{round:1,selectedChunkIds:['C1'],retrievalTrace:{fusion:{channels:{keyword:{status:'completed',returned:1},dense:{status:'completed',returned:1}}}},assessment:{stopReason:null,newSourceRefs:['C1']}},{round:2,selectedChunkIds:[],retrievalTrace:{fusion:{channels:{keyword:{status:'completed',returned:0},dense:{status:'unavailable',returned:0}}}},assessment:{stopReason:'no-progress',newSourceRefs:[]}}],stopReason:'no-progress',unavailableChannels:[{channel:'graph',reason:'not-connected-to-workspace'}],toolCalls:4,tokens:240,executedChannelAttempts:4,resumedRounds:1}}])));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html`);await page.getByText('Agentic 检索轮次（2）',{exact:true}).click();await page.getByText('停止原因：没有新增来源片段',{exact:true}).waitFor();await page.getByText('Graph RAG · 尚未接入当前工作区路径',{exact:true}).waitFor();await page.getByText('复用 1 轮已保存结果。',{exact:true}).waitFor();assert.equal(await page.getByText(/证据在语义上是否充分仍需后续核查/).count(),1);assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'/tmp/auto-r-agentic-rounds.png'});
 }finally{await browser?.close();await server.close();}
});
