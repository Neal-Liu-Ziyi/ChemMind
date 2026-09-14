import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
test('an unverified molecular report explains hidden statistics instead of silently disappearing',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});let browser;
 try{await server.listen();browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage();
  await page.addInitScript(()=>sessionStorage.setItem('molecular-quality',JSON.stringify({available:false,reason:'report-unverified',total:64,exact:64})));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/paper-quality.html`);
  await page.getByRole('alert').getByText('评估报告未通过核对，暂不显示统计。',{exact:true}).waitFor();assert.doesNotMatch(await page.locator('body').innerText(),/64\/64/);
 }finally{await browser?.close();await server.close();}
});
