import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
test('research progress explains alternatives and labels old result analyses on mobile',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
   sessionStorage.setItem('progress-state',JSON.stringify({version:1,state:{stageQuestion:'比较已有结果',status:'awaiting-decision',baseline:{description:'基线待确认',basis:'unknown',sourceIds:[]},questions:[],hypotheses:[],nextAction:null,decisionNote:''},requiresReview:false,effectiveStatus:'awaiting-decision',automation:{enabled:true,canExecute:false},context:{contextHash:'CTX',brief:{version:1,fields:{}},formalRecords:{evidence:4,hypotheses:2,experimentResults:4},sourceOptions:[]},actionComparison:{selectedKind:'propose-experiment',selectionReason:'已有描述性比较，继续准备区分性设计。',options:[{kind:'propose-experiment',status:'selected',reason:'已有待检验解释。',expectedLearning:'区分两个解释',requiredInputs:'对照与停止条件',cost:'仅为草稿，不执行实验'},{kind:'analyze-data',status:'alternative',reason:'已有分析记录可复用。',expectedLearning:'比较有效读数',requiredInputs:'当前结果',cost:'本地计算'}]}}));
   sessionStorage.setItem('research-action-fixture',JSON.stringify([{id:'A',kind:'analyze-data',state:'completed',resultCurrent:false,created_at:'2026-09-12T00:00:00Z',result:{summary:'历史批次保留两组之间的描述性差异。',requiredInputs:'核对当前版本',gaps:[],checks:[],comparisons:[{approvalId:'B',metricName:'Signal',runId:'R2',baselineRunId:'R1',difference:2,unit:'a.u.'}]}}]));
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html`);await page.getByRole('button',{name:'研究进展',exact:true}).click();await page.getByText('为什么选择这一步？',{exact:true}).click();await page.getByText('准备实验草稿 · 当前选择',{exact:true}).waitFor();await page.getByText('分析已有结果 · 备选',{exact:true}).waitFor();
  const region=page.getByRole('region',{name:'研究行动结果'});await region.getByText(/结果分析 · 行动已完成/).click();await region.getByText('历史分析快照；当前输入已有变化。',{exact:true}).waitFor();await region.getByText(/描述性差值/).click();await region.getByText('Signal · R2 − R1：2 a.u.',{exact:true}).waitFor();assert.equal(await region.getByRole('button',{name:'运行／重试当前行动',exact:true}).isDisabled(),true);assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'/tmp/auto-r-data-action-comparison.png'});
 }finally{await browser?.close();await server.close();}
});
