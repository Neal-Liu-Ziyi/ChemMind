import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium} from 'playwright';
import {fileURLToPath} from 'node:url';
test('program memory keeps conditions and counterexamples visible while marking unavailable source lessons',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>sessionStorage.setItem('program-memory-fixture',JSON.stringify({items:[],experiences:[{id:'E1',summary:'对照氧气暴露后再判断活性变化。',applicability:['有匹配的氧气对照'],nonApplicability:['尚未验证适用于钯催化体系'],counterexamples:['缺少其他体系的已验证反例'],evidenceType:'literature',available:false}]})));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html`);await page.getByRole('button',{name:'项目记忆',exact:true}).click();const summary=page.locator('summary').filter({hasText:'研究计划的可复用经验'});await summary.click();
  await page.getByText('来源已不可用或发生变化，这条经验不会用于当前对话。',{exact:true}).waitFor();await page.getByText('有匹配的氧气对照',{exact:true}).waitFor();await page.getByText('尚未验证适用于钯催化体系',{exact:true}).waitFor();await page.getByText('缺少其他体系的已验证反例',{exact:true}).waitFor();assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'/tmp/auto-r-program-experience.png'});
 }finally{await browser?.close();await server.close();}
});
