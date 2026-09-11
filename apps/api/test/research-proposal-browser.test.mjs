import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {prepareResearchProposal,researchProposalReviewDraft} from '../src/services/research-proposal-policy.mjs';
import {deriveResearchProgress} from '../src/services/research-progress-automation.mjs';
import {researchProposalFixture,proposalQuote} from '../../../tests/helpers/research-proposal-fixture.mjs';
test('the main workspace shows source-linked candidates and records hypotheses only after explicit review',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  const proposal=prepareResearchProposal(researchProposalFixture(),[{id:'S1',documentId:'D',text:proposalQuote,pages:[1],title:'Synthetic source'}]);
  const sources=[{id:'proposal:JOB:S1',sourceId:'S1',kind:'literature-citation',basis:'literature',label:'Synthetic source',url:'/api/projects/fixture/literature/D/file#page=1'}];
  const context={contextHash:'fixture-context',brief:{version:1,fields:{question:{value:proposal.objective}}},formalRecords:{evidence:0,hypotheses:0,experimentResults:0},sourceOptions:sources,researchProposal:{proposal,sources}};
  const state=deriveResearchProgress(context),progress={version:1,state,effectiveStatus:state.status,requiresReview:false,context,automation:{enabled:true,proposal:state,overrides:[]}};
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(({proposal,progress,review})=>{sessionStorage.setItem('research-proposal-fixture',JSON.stringify(proposal));sessionStorage.setItem('progress-state',JSON.stringify(progress));if(!sessionStorage.getItem('research-proposal-review-fixture'))sessionStorage.setItem('research-proposal-review-fixture',JSON.stringify(review));},{proposal,progress,review:{proposal,hypotheses:researchProposalReviewDraft(proposal),version:1,contextHash:'fixture-context',canReview:true,receipt:null}});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html`);
  const card=page.getByRole('region',{name:'竞争假设与实验草稿'});await card.waitFor();assert.match(await card.innerText(),/转化不足/);assert.match(await card.innerText(),/后处理损失/);assert.match(await card.innerText(),/该假设尚无已关联的原文依据/);assert.match(await card.innerText(),/观察如何改变判断/);
  await card.getByText('依据与限制',{exact:false}).click();assert.equal(await card.getByRole('link',{name:'查看原页'}).getAttribute('href'),'/api/projects/fixture/literature/D/file#page=1');
  await card.screenshot({path:'/tmp/auto-r-research-proposal.png'});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await card.getByRole('button',{name:'审阅并记录假设',exact:true}).click();const review=card.getByRole('region',{name:'审阅研究假设'});await review.getByLabel('审阅假设标题',{exact:true}).first().waitFor();
  const confirm=review.getByRole('button',{name:'确认并记录选中假设',exact:true});assert.equal(await confirm.isDisabled(),true);
  await review.getByLabel('审阅假设表述',{exact:true}).first().fill('修订后的可检验假设：可能存在转化不足。');await review.getByLabel('审阅证据关系',{exact:true}).selectOption('context');await review.getByLabel('本次审阅说明',{exact:true}).fill('已核对原句与适用范围，作为待检验解释记录。');
  await review.screenshot({path:'/tmp/auto-r-proposal-review.png'});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await review.getByLabel('我确认选中表述及证据关系，将其记录为待检验假设，而非已验证结论。',{exact:true}).check();await confirm.click();await review.getByRole('status').waitFor();assert.match(await review.innerText(),/未批准或执行实验/);
  const submitted=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('research-proposal-review-request')));assert.equal(submitted.researcherConfirmed,true);assert.match(submitted.hypotheses[0].statement,/修订后/);assert.equal(submitted.hypotheses[0].evidence[0].quote,proposalQuote);
  await page.reload();await page.getByRole('region',{name:'竞争假设与实验草稿'}).getByRole('button',{name:'审阅并记录假设',exact:true}).click();await page.getByRole('region',{name:'审阅研究假设'}).getByRole('status').waitFor();
  await page.getByRole('button',{name:'研究进展',exact:true}).click();await page.getByLabel('假设内容',{exact:true}).first().waitFor();assert.equal(await page.getByLabel('假设内容',{exact:true}).count(),2);assert.equal(await page.getByLabel('行动类型',{exact:true}).inputValue(),'propose-experiment');
  await page.getByText('当前竞争解释与实验草稿',{exact:true}).click();assert.equal(await page.getByRole('region',{name:'竞争假设与实验草稿'}).count(),2);assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});
