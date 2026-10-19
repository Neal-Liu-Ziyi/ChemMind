import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {harness} from './fixtures/research-scheme-fixtures.mjs';
import {executeResearchScheme} from '../src/services/research-scheme-service.mjs';
import {bindFeedback,normalizeFeedback,applyFeedback} from '../src/services/scheme-feedback-policy.mjs';
import {schemeReport,schemeReportHtml} from '../src/services/research-scheme-report.mjs';

test('feedback card records/corrects observations, requires explicit sharing and target applicability review, and exports history',
 {skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:90000},async()=>{
 const h=harness(),result=await executeResearchScheme(h.task,h.deps);
 let run={...h.task,result,status:'completed',stage:'complete',scopeCurrent:true,sourceWarnings:[],history:[{id:h.task.id,version:1,status:'completed'}],budget:{calls:6,tokens:1200,maxCalls:16,maxTokens:160000}},history=[];
 const foreign={id:'L-foreign',shareId:'SHARE-1',originProjectName:'另一个测试项目',fact:'软件测试：该体系未检出目标产物。',interpretation:'未决解释',boundary:'仅限原体系。',sourceBinding:{contract:{transformation:'Fixture transformation',fixedComponents:['Fixture component']}}};
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});let browser;
 try{
  await server.listen();browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});
  const page=await browser.newPage(),errors=[],writes=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/projects/P/research-schemes/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path.endsWith('/report'))return route.fulfill({json:{markdown:schemeReport(run),html:schemeReportHtml(run)}});
   if(path.endsWith('/feedback-options'))return route.fulfill({json:{targets:[{id:'OTHER',name:'目标测试项目'}],lessons:[foreign]}});
   if(path.endsWith('/feedback-history'))return route.fulfill({json:history});
   if(route.request().method()==='POST'){
    const body=route.request().postDataJSON();writes.push({path,body});
    if(path.endsWith('/feedback')){
     assert.equal(body.expectedVersion,run.version);assert.equal(body.researcherConfirmed,true);
     const entry={id:`F${history.length+1}`,rootId:body.rootId||'F1',revision:history.length+1,reason:body.reason,binding:body.rootId?history[0].binding:bindFeedback(run,body.rowId),...normalizeFeedback(body.input,bindFeedback(run,body.rowId))};
     history.unshift(entry);run={...run,id:`SCHEME-${run.version+1}`,version:run.version+1,stage:'feedback-complete',result:applyFeedback(run.result,entry),history:[{id:`SCHEME-${run.version+1}`,version:run.version+1,status:'completed'},...run.history]};
    }
    if(path.endsWith('/feedback-share'))return route.fulfill({json:{id:'SHARED',action:body.action}});
    if(path.endsWith('/import-feedback'))run={...run,id:`SCHEME-${run.version+1}`,version:run.version+1,result:{...run.result,sharedLessons:[{...foreign,feedbackSource:{revision:1},applicability:body.applicability,differences:body.differences,exceptions:body.exceptions}]}};
   }
   return route.fulfill({json:run});
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-scheme.html`);
  await page.getByRole('button',{name:'记录实验反馈',exact:true}).click();
  await page.getByLabel('对应实验组',{exact:true}).selectOption(result.screenings[0].id);
  await page.getByLabel('样品／实验编号',{exact:true}).fill('软件测试样品');
  await page.getByLabel('实验时间（本地时区）',{exact:true}).fill('2020-01-01T12:00');
  await page.getByLabel('实际观察记录',{exact:true}).fill('软件测试：分析收率为 35%，待验证竞争解释。');
  await page.getByLabel('实测数值',{exact:true}).fill('35');await page.getByLabel('检测方法',{exact:true}).fill('GC');
  await page.getByLabel('实际反应条件',{exact:true}).selectOption('deviations');await page.getByLabel('实际使用条件／变化',{exact:true}).fill('测试夹具条件');
  await page.getByText('有效性、检出限与解释',{exact:true}).click();await page.getByLabel('校准／内标说明',{exact:true}).fill('软件测试校准');
  assert.equal(await page.getByRole('button',{name:'保存反馈并更新相关判断',exact:true}).isDisabled(),true);
  for(const width of [1440,768,390]){await page.setViewportSize({width,height:1000});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
  await page.setViewportSize({width:1200,height:1000});await page.getByLabel('对应实验组',{exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:'/tmp/autoresearch-feedback-form.png'});
  await page.getByLabel('我确认这是实际观察，并已核对对应实验组。',{exact:true}).check();await page.getByRole('button',{name:'保存反馈并更新相关判断',exact:true}).click();
  await page.getByText('研究方案与简报 · v2',{exact:true}).waitFor();assert.equal(writes.length,1);assert.equal(writes[0].body.input.metric.value,35);
  await page.getByRole('button',{name:'纠正这条观察',exact:true}).click();await page.getByLabel('实测数值',{exact:true}).fill('42');await page.getByLabel('本次纠正原因',{exact:true}).fill('纠正输入数值');
  await page.getByLabel('我确认这是实际观察，并已核对对应实验组。',{exact:true}).check();await page.getByRole('button',{name:'保存反馈并更新相关判断',exact:true}).click();await page.getByText('研究方案与简报 · v3',{exact:true}).waitFor();
  assert.equal(writes[1].body.expectedFeedbackRevision,1);assert.equal(history[1].input.metric.value,35);assert.equal(history[0].input.metric.value,42);
  await page.getByRole('button',{name:'反馈修订历史',exact:true}).click();await page.getByText('已保存的反馈修订',{exact:true}).waitFor();
  await page.getByRole('button',{name:'管理此经验共享',exact:true}).click();await page.getByLabel('目标项目',{exact:true}).selectOption('OTHER');await page.getByLabel('共享／撤回原因',{exact:true}).fill('允许测试共享');
  await page.getByRole('button',{name:'允许向此项目共享',exact:true}).click();await page.getByText('仅向所选项目开放，对方仍需核对适用性。',{exact:true}).waitFor();assert.equal(writes.at(-1).body.targetProjectId,'OTHER');
  await page.getByRole('button',{name:'核对对本项目的适用性',exact:true}).click();await page.getByLabel('哪些内容适用于当前反应体系？',{exact:true}).fill('对照检测方法');await page.getByLabel('体系差异／不能直接迁移的内容',{exact:true}).fill('不同底物，不能转移产率');await page.getByLabel('例外与待验证事项',{exact:true}).fill('重新核对校准');await page.getByRole('button',{name:'确认按此边界引入',exact:true}).click();await page.getByText('研究方案与简报 · v4',{exact:true}).waitFor();
  const download=page.waitForEvent('download');await page.getByRole('button',{name:'导出图文简报',exact:true}).click();const file=await download,html=await readFile(await file.path(),'utf8');assert.match(html,/分析收率 42 %/);assert.match(html,/不同底物，不能转移产率/);
  await page.getByRole('heading',{name:'实验反馈与经验复用',exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:'/tmp/autoresearch-feedback-result.png'});
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});
