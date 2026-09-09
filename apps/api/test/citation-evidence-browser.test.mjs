import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {acquisitionPdf} from '../../../tests/helpers/acquisition-pdf.mjs';
test('human citation labels open exact quotes and context before the marked PDF region',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1150,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const quote='Activity decreased after reuse.',region={pageNumber:1,bbox:[.04,.05,.6,.1]};
  await page.route('**/vendor/pdfjs/*',async route=>route.fulfill({contentType:'text/javascript',body:await readFile(fileURLToPath(new URL(`../../../node_modules/pdfjs-dist/build/${new URL(route.request().url()).pathname.split('/').at(-1)}`,import.meta.url)))}));
  await page.route('**/api/**',route=>route.request().url().endsWith('/citations/S13')?route.fulfill({json:{context:`Before. ${quote} After.`,quotes:[{quote,claim:'A decline was observed in the cited experiment.',conditions:'Third cycle only.',pages:[1],regions:[region]}],regions:[region],precision:'exact-excerpt'}}):route.fulfill({contentType:'application/pdf',body:acquisitionPdf(quote)}));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/citation-evidence.html`);
  await page.getByText('项目文献 26 篇 · 涉及 30 页',{exact:true}).waitFor();assert.equal(await page.getByText(/获取 0 篇/).count(),0);
  assert.equal(await page.getByRole('button',{name:'文献 1 · 第 1 页',exact:true}).count(),2);assert.equal(await page.locator('code').innerText(),'S13');
  await page.getByRole('button',{name:'文献 1 · 第 1 页',exact:true}).first().click();await page.locator('blockquote').filter({hasText:quote}).waitFor();
  assert.equal(await page.locator('canvas').count(),0);
  await page.getByText('查看前后文',{exact:true}).click();assert.equal(await page.locator('mark').innerText(),quote);
  await page.screenshot({path:'/tmp/auto-r-citation-quote.png'});
  await page.getByRole('button',{name:'定位到原页 1',exact:true}).click();await page.getByText('1 / 1',{exact:true}).waitFor();
  await page.waitForFunction(()=>{const canvas=document.querySelector('canvas');return canvas&&canvas.width===900;});
  assert.equal(await page.getByLabel('引用原文区域').count(),1);
  await page.screenshot({path:'/tmp/auto-r-citation-region.png'});
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});
