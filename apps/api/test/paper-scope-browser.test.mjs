import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
test('ambiguous paper queries ask scope before dispatch; explicit online requests override a remembered local choice',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1000,height:900}});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html`);
  await page.getByRole('textbox').fill('哪些论文直接研究苯甲酸与乙醇');await page.getByRole('button',{name:'发送',exact:true}).click();
  await page.getByRole('dialog',{name:'选择文献范围'}).waitFor();assert.equal(await page.evaluate(()=>sessionStorage.getItem('function-request')),null);
  await page.getByRole('button',{name:'仅项目已有论文',exact:true}).click();await page.waitForFunction(()=>sessionStorage.getItem('function-request'));
  const local=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('function-request')));assert.equal(local.sourceMode,'imported');assert.equal(local.onlineAllowed,false);
  await page.evaluate(()=>sessionStorage.removeItem('function-request'));await page.reload();
  await page.getByRole('textbox').fill('联网搜索新的论文');await page.getByRole('button',{name:'发送',exact:true}).click();await page.waitForFunction(()=>sessionStorage.getItem('function-request'));
  const online=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('function-request')));assert.equal(online.onlineAllowed,true);assert.equal(online.sourceMode,undefined);
  assert.equal(await page.getByRole('dialog',{name:'选择文献范围'}).count(),0);
 }finally{await browser?.close();await server.close();}
});
