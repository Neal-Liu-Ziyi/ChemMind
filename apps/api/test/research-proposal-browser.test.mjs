import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {prepareResearchProposal} from '../src/services/research-proposal-policy.mjs';
import {deriveResearchProgress} from '../src/services/research-progress-automation.mjs';
import {researchProposalFixture,proposalQuote} from '../../../tests/helpers/research-proposal-fixture.mjs';
test('the main workspace shows competing explanations and a source-linked experimental draft without formal promotion',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  const proposal=prepareResearchProposal(researchProposalFixture(),[{id:'S1',documentId:'D',text:proposalQuote,pages:[1],title:'Synthetic source'}]);
  const sources=[{id:'proposal:JOB:S1',sourceId:'S1',kind:'literature-citation',basis:'literature',label:'Synthetic source',url:'/api/projects/fixture/literature/D/file#page=1'}];
  const context={contextHash:'fixture-context',brief:{version:1,fields:{question:{value:proposal.objective}}},formalRecords:{evidence:0,hypotheses:0,experimentResults:0},sourceOptions:sources,researchProposal:{proposal,sources}};
  const state=deriveResearchProgress(context),progress={version:1,state,effectiveStatus:state.status,requiresReview:false,context,automation:{enabled:true,proposal:state,overrides:[]}};
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(({proposal,progress})=>{sessionStorage.setItem('research-proposal-fixture',JSON.stringify(proposal));sessionStorage.setItem('progress-state',JSON.stringify(progress));},{proposal,progress});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html`);
  const card=page.getByRole('region',{name:'竞争假设与实验草稿'});await card.waitFor();assert.match(await card.innerText(),/转化不足/);assert.match(await card.innerText(),/后处理损失/);assert.match(await card.innerText(),/该假设尚无已关联的原文依据/);assert.match(await card.innerText(),/观察如何改变判断/);
  await card.getByText('依据与限制',{exact:false}).click();assert.equal(await card.getByRole('link',{name:'查看原页'}).getAttribute('href'),'/api/projects/fixture/literature/D/file#page=1');
  await card.screenshot({path:'/tmp/auto-r-research-proposal.png'});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByRole('button',{name:'研究进展',exact:true}).click();await page.getByLabel('假设内容',{exact:true}).first().waitFor();assert.equal(await page.getByLabel('假设内容',{exact:true}).count(),2);assert.equal(await page.getByLabel('行动类型',{exact:true}).inputValue(),'propose-experiment');
  await page.getByText('当前竞争解释与实验草稿',{exact:true}).click();assert.equal(await page.getByRole('region',{name:'竞争假设与实验草稿'}).count(),2);assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});
