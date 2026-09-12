import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {prepareResearchProposal,researchProposalReviewDraft} from '../src/services/research-proposal-policy.mjs';
import {researchProposalFixture,proposalQuote} from '../../../tests/helpers/research-proposal-fixture.mjs';
import {experimentDesignFixture} from '../../../tests/helpers/experiment-design-fixture.mjs';
import {checkExperimentalDesign} from '@auto-r/contracts/experiment-design';
test('experiment groups autosave, require source recheck and create a bounded approval from the workspace',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  const proposal=prepareResearchProposal(researchProposalFixture(),[{id:'S1',documentId:'D',text:proposalQuote,pages:[1],title:'Synthetic source'}]);
  const review={proposal,hypotheses:researchProposalReviewDraft(proposal),canReview:false,receipt:{id:'RREV-fixture',createdAt:'2026-09-12T00:00:00Z',records:{hypotheses:[{recordId:'H1'},{recordId:'H2'}],evidence:[{recordId:'E1'}]}}};
  const input={objective:'合成测试：比较两因素组合',researchMode:'mechanism',hypothesisIds:['H1','H2'],...experimentDesignFixture()};
  const plan={planId:'PLAN-fixture',version:1,versionId:'EPV-fixture-1',input,contextHash:'context-1',context:{hash:'context-1',stageGoal:proposal.objective,availableHypotheses:proposal.hypotheses.map(h=>({id:h.id,title:h.title,statement:h.statement,status:'active',version:1})),sourceChecks:[{id:'S1',label:'Synthetic source',quote:proposalQuote,url:'/api/projects/fixture/literature/D/file#page=1'}]},requiresReview:false,editable:true,readiness:checkExperimentalDesign(input),approval:null,versions:[{version:1,reason:'Prepared from reviewed hypotheses',actor:'automation'}]};
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});page.on('response',r=>{if(r.status()>=400)console.error('Browser resource:',r.status(),r.url());});
  await page.addInitScript(({proposal,review,plan})=>{for(const [key,value] of [['research-proposal-fixture',proposal],['research-proposal-review-fixture',review],['workspace-experiment-fixture',plan]])if(!sessionStorage.getItem(key))sessionStorage.setItem(key,JSON.stringify(value));},{proposal,review,plan});
  const open=async()=>{await page.getByRole('button',{name:'审阅并记录假设',exact:true}).click();await page.getByRole('button',{name:'实验方案',exact:true}).click();await page.getByRole('table',{name:'计划试验组'}).waitFor();};
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html`);await open();let panel=page.locator('.workspace-experiment-plan');assert.equal(await panel.getByRole('table').getByRole('row').count(),5);
  await panel.getByText('编辑方案内容',{exact:true}).click();await panel.getByLabel('重复次数',{exact:true}).nth(1).fill('2');await panel.getByLabel('试验总数上限',{exact:true}).fill('5');await panel.getByText('实验草稿已保存',{exact:true}).waitFor();
  const requests=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('experiment-plan-requests')));assert.equal(requests.length,1);assert.equal(requests[0].body.input.design.runs[1].replicates,2);
  await panel.getByLabel('研究模式',{exact:true}).selectOption('reaction-discovery');await page.waitForFunction(()=>JSON.parse(sessionStorage.getItem('workspace-experiment-fixture')).input.researchMode==='reaction-discovery');
  await panel.getByText('设计检查与科学审阅事项 · 结构检查通过',{exact:true}).click();await panel.getByText('先例检索范围与产物身份',{exact:true}).waitFor();await panel.getByText('这里复用审批所用的结构与资源检查，不判定科学适用性或成功率。',{exact:true}).waitFor();
  await panel.getByLabel('尚未满足的前提（解决后清除）',{exact:true}).fill('等待核对已补充的输入');await panel.getByText('实验草稿已保存',{exact:true}).waitFor();assert.equal(await panel.getByRole('button',{name:'批准已列出的试验组',exact:true}).isDisabled(),true);
  await panel.getByLabel('尚未满足的前提（解决后清除）',{exact:true}).fill('');await panel.getByText('实验草稿已保存',{exact:true}).waitFor();assert.equal((await page.evaluate(()=>JSON.parse(sessionStorage.getItem('workspace-experiment-fixture')))).readiness.status,'passed');
  await page.reload();await open();panel=page.locator('.workspace-experiment-plan');assert.match(await panel.innerText(),/试验数量上限：5/);
  await page.evaluate(()=>{const p=JSON.parse(sessionStorage.getItem('workspace-experiment-fixture'));p.context.hash='context-2';p.requiresReview=true;sessionStorage.setItem('workspace-experiment-fixture',JSON.stringify(p));});
  await panel.getByRole('button',{name:'刷新当前依据',exact:true}).click();await panel.getByText('目标、假设或来源已变化，请核对当前依据后再保存或批准。',{exact:true}).waitFor();assert.equal(await panel.getByRole('button',{name:'批准已列出的试验组',exact:true}).isDisabled(),true);
  await panel.getByRole('button',{name:'已核对当前依据，保存此草稿',exact:true}).click();await panel.getByText('实验草稿已保存',{exact:true}).waitFor();await panel.getByLabel('审批说明',{exact:true}).fill('已核对五次试验的条件、测量口径与停止规则。');await panel.getByLabel('我已核对当前研究约束、试验组、假设、测量与停止条件，实验由研究人员执行。',{exact:true}).check();await panel.getByRole('button',{name:'批准已列出的试验组',exact:true}).click();await panel.getByText('已批准的试验与重复：5。等待研究人员执行并提交对应结果；系统没有执行实验。',{exact:true}).waitFor();
  const final=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('workspace-experiment-fixture')));assert.equal(final.approval.records.experiments.length,5);assert.ok(final.approval.records.experiments.some(e=>e.runId==='R2'&&e.replicate===2));assert.equal(final.version,6);assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await panel.screenshot({path:'/tmp/auto-r-workspace-experiment-plan.png'});
 }finally{await browser?.close();await server.close();}
});
