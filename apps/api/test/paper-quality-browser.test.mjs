import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
test('evaluations default to automatic checks without annotation forms and reuse saved results',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1200,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/paper-quality.html`);
 await page.getByRole('heading',{name:'检查完成',exact:true}).waitFor();await page.getByRole('heading',{name:'语义检索索引',exact:true}).waitFor();assert.match(await page.locator('body').innerText(),/1568 \/ 1568/);assert.equal(await page.locator('textarea,input').count(),0);assert.match(await page.locator('body').innerText(),/全库检索准确率：未验证/);assert.equal(await page.evaluate(()=>sessionStorage.getItem('quality-posts')),'1');
 await page.reload();await page.getByRole('heading',{name:'检查完成',exact:true}).waitFor();assert.equal(await page.evaluate(()=>sessionStorage.getItem('quality-posts')),'1');
 await page.setViewportSize({width:390,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);await page.screenshot({path:'/tmp/auto-r-paper-quality.png',fullPage:true});
 }finally{await browser?.close();await server.close();}
});
