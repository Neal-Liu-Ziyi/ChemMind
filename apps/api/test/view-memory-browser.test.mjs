import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';

test('chat refresh preserves the session, reading position and expanded details after async loading',
 {skip:process.env.RUN_FUNCTIONS_BROWSER_TESTS!=='1',timeout:60000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});let browser;
 try{
  await server.listen();browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1250,height:900}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
   if(!sessionStorage.getItem('chat-scroll-fixture'))sessionStorage.setItem('chat-scroll-fixture',JSON.stringify(Array.from({length:18},(_,i)=>({id:`CHAT-scroll-${i}`,projectId:'fixture',state:'completed',phase:'completed',sequence:i+1,message:`测试问题 ${i}`,progress:{},attachmentIds:[],result:{answer:('测试正文，保留阅读位置。\n\n').repeat(8),kind:'answer',researchNotes:'',citations:[],warnings:[],modelCalls:[],...(i===8?{paperScope:{documentIds:['D'],excludeDocumentIds:[],documents:[{id:'D',title:'展开后保留的文献范围'}],scopeQuote:'只看这一篇'}}:{})},createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}))));
  });
  const url=`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html`;
  await page.goto(url);await page.locator('#chat-CHAT-scroll-17').waitFor();await page.waitForURL(/sessionId=fixture-session/);
  await page.addStyleTag({content:'.chat-page{height:850px!important}.chat-timeline{max-height:600px!important}'});
  const timeline=page.locator('.chat-timeline');
  await timeline.evaluate(el=>{el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));el.scrollTop=el.querySelector('#chat-CHAT-scroll-8').offsetTop-el.offsetTop+120;});
  await page.waitForFunction(()=>Object.keys(sessionStorage).some(k=>k.includes('scroll')&&k.startsWith('auto-r-view-v1:')));
  const before=await timeline.evaluate(el=>el.scrollTop);assert.ok(before>1000);
  // Real details in the saved chat DOM should reopen before restoring height.
  const detail=timeline.locator('details').first();assert.equal(await detail.count(),1);await detail.evaluate(el=>{el.open=true;el.dispatchEvent(new Event('toggle',{bubbles:true}));});
  await page.waitForTimeout(100);await page.reload();await page.addStyleTag({content:'.chat-page{height:850px!important}.chat-timeline{max-height:600px!important}'});
  await page.locator('#chat-CHAT-scroll-17').waitFor();await page.waitForFunction(top=>Math.abs(document.querySelector('.chat-timeline').scrollTop-top)<3,before);
  assert.equal(await detail.evaluate(el=>el.open),true);
  await page.waitForTimeout(2300);assert.ok(Math.abs(await timeline.evaluate(el=>el.scrollTop)-before)<3,'polling must not jump to the bottom');
  await timeline.hover();await page.mouse.wheel(0,300);await page.waitForTimeout(200);assert.ok(await timeline.evaluate(el=>el.scrollTop)>before+100,'restoration must yield to user scrolling');
  await page.getByRole('button',{name:'项目功能',exact:true}).click();await page.getByRole('button',{name:/分析已导入文献/}).waitFor();await page.reload();await page.getByRole('button',{name:/分析已导入文献/}).waitFor();
  await page.goto(url+'?sessionId=another-session');await page.locator('#chat-CHAT-scroll-17').waitFor();assert.equal(await page.getByRole('button',{name:/分析已导入文献/}).count(),0,'another session must not inherit the old open pane');
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});
