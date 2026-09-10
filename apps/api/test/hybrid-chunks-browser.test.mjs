import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
test('chat shows completed, unavailable and inapplicable channels without claiming all three ran',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>sessionStorage.setItem('hybrid-trace-fixture',JSON.stringify([{used:false,fusion:{method:'weighted-rrf',channels:{keyword:{status:'completed',returned:2,filtered:1},dense:{status:'unavailable',returned:0,filtered:0},entity:{status:'not-applicable',returned:0,filtered:0}}}}])));
 await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html`);await page.getByText('检索通道与融合',{exact:true}).click();assert.match(await page.locator('body').innerText(),/关键词：2 个有效片段/);assert.match(await page.locator('body').innerText(),/语义向量：不可用/);assert.match(await page.locator('body').innerText(),/化学实体：不适用/);
 await page.setViewportSize({width:390,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);await page.screenshot({path:'/tmp/auto-r-hybrid-channels.png'});
 }finally{await browser?.close();await server.close();}
});
