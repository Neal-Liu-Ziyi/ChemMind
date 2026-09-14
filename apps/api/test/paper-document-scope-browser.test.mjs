import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
test('chat exposes selected paper names and exclusions without claiming whole-paper reading',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}});
 await page.addInitScript(()=>sessionStorage.setItem('paper-scope-fixture',JSON.stringify({mode:'selected',documentIds:['D2'],excludeDocumentIds:['D1'],scopeQuote:'只看前面第二篇',documents:[{id:'D2',title:'External calibration study'}]})));
 await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html`);await page.getByText('本轮文献范围 · 1 篇 · 已排除 1',{exact:true}).click();await page.getByText('External calibration study',{exact:true}).waitFor();await page.getByText('这里记录选定的论文，不代表已逐页阅读全文。',{exact:true}).waitFor();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }finally{await browser?.close();await server.close();}
});
