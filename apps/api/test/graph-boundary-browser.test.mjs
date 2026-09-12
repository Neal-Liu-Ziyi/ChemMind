import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
test('program inventory retains planned-target status and requires refreshed interpretation before approval',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/graph-boundary.html`);
 await page.getByText('待验证反应目标，非已观测反应：1',{exact:true}).waitFor();await page.getByText('此摘要使用历史解释规则；确认前请生成当前摘要。',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Approve Summary',exact:true}).isDisabled(),true);assert.equal(await page.getByRole('button',{name:'Reject',exact:true}).isEnabled(),true);assert.deepEqual(errors,[]);await page.screenshot({path:'/tmp/auto-r-graph-boundary.png',fullPage:true});
 }finally{await browser?.close();await server.close();}
});
