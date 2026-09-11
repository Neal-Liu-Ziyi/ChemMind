import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {researchDecisionFixture} from '../../../tests/helpers/research-decision-fixture.mjs';
test('chat shows model action alternatives and stopping conditions without an approval button',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const decision={...researchDecisionFixture(),id:'RDEC-fixture',missingInputs:['等待确认目标页的实验归属。'],evidence:[]};await page.addInitScript(d=>sessionStorage.setItem('research-decision-fixture',JSON.stringify(d)),decision);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html`);const card=page.locator('.research-decision-card');await card.getByText('行动建议：补读来源',{exact:true}).waitFor();await card.getByText('备选行动与资源',{exact:true}).click();await card.getByText('等待',{exact:true}).waitFor();await card.getByText('输入与停止条件',{exact:true}).click();await card.getByText('尚缺：等待确认目标页的实验归属。',{exact:true}).waitFor();await card.getByText(decision.stopConditions[0],{exact:true}).waitFor();assert.equal(await card.getByRole('button',{name:/批准|执行实验/}).count(),0);assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await card.screenshot({path:'/tmp/auto-r-model-action-decision.png'});
 }finally{await browser?.close();await server.close();}
});
