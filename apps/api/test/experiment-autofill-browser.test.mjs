import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {experimentDesignFixture} from '../../../tests/helpers/experiment-design-fixture.mjs';
import {researchProposalFixture,proposalQuote} from '../../../tests/helpers/research-proposal-fixture.mjs';
import {prepareResearchProposal,researchProposalReviewDraft} from '../src/services/research-proposal-policy.mjs';
test('automatic form fill previews before applying and leaves manual drafts intact',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  const input={objective:'Autofill fixture',researchMode:'mechanism',hypothesisIds:['H1','H2'],...experimentDesignFixture()};
  const plan={planId:'P1',version:1,versionId:'V1',input:{...input,design:null,strategy:'conceptual'},contextHash:'context1',context:{hash:'context1',stageGoal:'Autofill fixture',availableHypotheses:['H1','H2'].map(id=>({id,title:id,statement:id,status:'active',version:1})),sourceChecks:[]},editable:true,requiresReview:false,readiness:{status:'incomplete',findings:[]},approval:null,versions:[{version:1,reason:'Initial',actor:'automation'}]};
  const suggestion={id:'SUG1',state:'completed',stale:false,error:null,suggestion:{input:{...input,prerequisites:['Review the generated conditions.']},references:[]}};
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}});
  const proposal=prepareResearchProposal(researchProposalFixture(),[{id:'S1',documentId:'D',text:proposalQuote,pages:[1],title:'Synthetic source'}]);
  const review={proposal,hypotheses:researchProposalReviewDraft(proposal),canReview:false,receipt:{id:'RREV',records:{hypotheses:[{recordId:'H1'},{recordId:'H2'}],evidence:[]}}};
  await page.addInitScript(({plan,suggestion,proposal,review})=>{sessionStorage.setItem('research-proposal-fixture',JSON.stringify(proposal));sessionStorage.setItem('workspace-experiment-fixture',JSON.stringify(plan));sessionStorage.setItem('autofill-suggestion',JSON.stringify(suggestion));sessionStorage.setItem('research-proposal-review-fixture',JSON.stringify(review));},{plan,suggestion,proposal,review});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html`);
  await page.addStyleTag({content:await readFile(new URL('../../web/src/v2/styles.css',import.meta.url),'utf8')});
  await page.getByRole('button',{name:'审阅并记录假设',exact:true}).click();await page.getByRole('button',{name:'实验方案',exact:true}).click();
  await page.getByRole('button',{name:'自动生成填写建议',exact:true}).click();await page.getByText('预览自动填写内容',{exact:true}).waitFor();
  assert.equal((await page.evaluate(()=>JSON.parse(sessionStorage.getItem('workspace-experiment-fixture')))).version,1);
  await page.locator('.experiment-autofill').screenshot({path:'/tmp/auto-r-autofill-preview.png'});
  await page.getByRole('button',{name:'采用建议并保存为草稿新版本',exact:true}).click();await page.getByText('建议已保存为草稿，请核对待确认事项。',{exact:true}).waitFor();
  const result=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('workspace-experiment-fixture')));assert.equal(result.version,2);assert.equal(result.input.design.runs.length,4);assert.equal(result.approval,null);
  assert.equal(await page.getByRole('button',{name:'批准已列出的试验组',exact:true}).isEnabled(),false);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }finally{await browser?.close();await server.close();}
});
