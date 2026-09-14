import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
test('existing records prepare an editable draft without a paper chat or an experiment approval',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
   const records={contextHash:'records-v1',editable:true,project:{objective:'比较当前解释'},goal:null,hypotheses:[{id:'H1',title:'解释一',statement:'合成测试假设',version:1}],evidence:[{id:'E1',title:'已有观察',summary:'合成测试记录',evidence_basis:'observed',source_type:'experiment',provenance:{recordingMode:'historical-replay',measurementChecks:[{usable:false}]}}],links:[{hypothesis_id:'H1',evidence_id:'E1'}],plans:[]};
   const input={objective:'比较当前解释',researchMode:'undetermined',hypothesisIds:['H1'],strategy:'conceptual',strategyRationale:'等待设计',modeRationale:'',design:null,controls:[],metrics:[],decisionCriteria:[],prerequisites:['补全设计'],stopConditions:[],safetyBoundaries:[]};
   const plan={planId:'PLAN-fixture',version:1,versionId:'EPV-fixture-1',input,contextHash:'context-1',context:{hash:'context-1',stageGoal:'比较当前解释',availableHypotheses:[{id:'H1',title:'解释一',statement:'合成测试假设',status:'active',version:1}],sourceChecks:[{id:'E1',label:'已有观察',quote:'合成测试记录',url:''}]},requiresReview:false,editable:true,readiness:{status:'incomplete',findings:[{code:'DESIGN_REQUIRED',field:'design'}]},approval:null,versions:[{version:1,reason:'Prepared from existing records',actor:'automation'}]};
   records.evidence.push({id:'E2',title:'已归档论文依据',summary:'历史原文记录',evidence_basis:'reported',source_type:'literature',sourceAvailable:false});records.links.push({hypothesis_id:'H1',evidence_id:'E2'});
   sessionStorage.setItem('record-selection-fixture',JSON.stringify(records));sessionStorage.setItem('workspace-experiment-fixture',JSON.stringify(plan));sessionStorage.setItem('experiment-state-fixture',JSON.stringify({project:{id:'fixture',mode:'research',status:'active'},candidates:[],experiments:[],hypotheses:[],evidence:[],reactions:[],experimentResults:[]}));
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html?experiments&empty`);
  await page.getByRole('button',{name:'用已有记录规划',exact:true}).click();const panel=page.locator('.record-driven-planning');
  assert.equal(await panel.getByRole('button',{name:'整理为实验草稿',exact:true}).isDisabled(),true);
  await panel.getByRole('checkbox',{name:/解释一/}).check();assert.equal(await panel.getByRole('checkbox',{name:/已有观察/}).isChecked(),true);
  assert.equal(await panel.getByRole('checkbox',{name:/已归档论文依据/}).isDisabled(),true);assert.equal(await panel.getByRole('checkbox',{name:/已归档论文依据/}).isChecked(),false);
  await panel.getByText('原始来源不可用或已有变化。历史记录仍保留，请恢复或重新核对来源后再选择。',{exact:true}).waitFor();
  await panel.getByText('历史回放记录',{exact:true}).waitFor();await panel.getByText('部分测量不可用，需先解决有效性问题再作判断。',{exact:true}).waitFor();
  await panel.getByRole('button',{name:'整理为实验草稿',exact:true}).click();await panel.getByRole('button',{name:'实验方案',exact:true}).click();
  const draft=panel.locator('.workspace-experiment-plan');await draft.getByText('仍需明确',{exact:true}).waitFor();assert.equal(await draft.getByRole('button',{name:'批准已列出的试验组',exact:true}).isDisabled(),true);
  const request=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('record-selection-request')));assert.deepEqual(request.hypothesisIds,['H1']);assert.deepEqual(request.evidenceIds,['E1']);assert.equal(request.objective,'比较当前解释');assert.equal(request.researcherConfirmed,undefined);
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('research-proposal-review-request')),null);assert.equal(await page.evaluate(()=>sessionStorage.getItem('experiment-plan-requests')),null);
  assert.equal(await draft.locator('a[href=""]').count(),0);assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await panel.screenshot({path:'/tmp/auto-r-record-driven-planning.png'});
 }finally{await browser?.close();await server.close();}
});
