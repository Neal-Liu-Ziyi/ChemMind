import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {harness} from './fixtures/research-scheme-fixtures.mjs';
import {matrixFixture} from './fixtures/condition-matrix-fixtures.mjs';
import {executeResearchScheme} from '../src/services/research-scheme-service.mjs';
import {schemePresentation} from '../src/services/scheme-generation-context.mjs';

test('matrix factors, six rows and per-substrate condition budget are visible and editable',
 {skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const h=harness(),generate=h.deps.generate;
 Object.assign(h.task.request,{conditionDesign:'matrix-v1',screeningCount:6});
 h.deps.generate=async args=>args.outputSchema.name.includes('condition_matrix')?{output:matrixFixture(),usage:{input_tokens:10,output_tokens:10}}:generate(args);
 const result=await executeResearchScheme(h.task,h.deps);
 const run={...h.task,request:{...h.task.request,selectionMode:'all-selected',screeningCount:1,conditionsPerSubstrate:6},result,status:'completed',stage:'complete',scopeCurrent:true,sourceWarnings:[],history:[],budget:{calls:4,tokens:1000,maxCalls:16,maxTokens:160000}};
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});let browser;
 try{
  await server.listen();browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  let recommendationRequests=0;
  await page.route('**/api/projects/P/recommendations?*',route=>{recommendationRequests++;return route.fulfill({json:{runs:[]}});});
  await page.route('**/api/projects/P/procurement',route=>route.fulfill({json:{quotes:[],settings:{}}}));
  await page.route('**/api/projects/P/research-schemes/**',route=>route.fulfill({json:run}));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-scheme.html`);
  const matrix=page.getByRole('region',{name:'初筛条件矩阵'});await matrix.waitFor();
  assert.match(await matrix.innerText(),/2 Solvent × 3 Temperature · 6 组条件/);
  assert.equal(await page.getByRole('region',{name:'实验条件总览'}).locator('tbody tr').count(),6);
  await page.getByRole('button',{name:'调整方案',exact:true}).click();
  const count=page.getByLabel('每个底物条件组数上限（1–24）');assert.equal(await count.inputValue(),'6');await count.fill('12');
  await page.getByLabel('希望调整什么？').fill('比较更多有依据的条件');
  const posted=page.waitForRequest(r=>r.url().endsWith('/revise')&&r.method()==='POST');
  await page.getByRole('button',{name:'保存修订并生成'}).click();
  const body=(await posted).postDataJSON();assert.equal(body.conditionsPerSubstrate,12);assert.equal(body.screeningCount,1);
  for(const width of [1440,390]){await page.setViewportSize({width,height:1000});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
  await page.setViewportSize({width:1440,height:1000});assert.equal(await page.locator('.scheme-card').count(),1);
  await matrix.screenshot({path:'/tmp/condition-matrix-ui.png'});assert.deepEqual(errors,[]);
  run.result=schemePresentation({...result,contract:{...result.contract,inputKind:'confirmed-fixed-reaction'},
   candidates:result.candidates.map(c=>({...c,reactants:[{name:'固定底物A',canonicalSmiles:'C=C'},{name:'固定底物B',canonicalSmiles:'CO'},{name:'苯甲酸',canonicalSmiles:'O=C(O)c1ccccc1'}]})),
   selectionProgress:{total:1,processed:1,generated:1,items:[{candidateId:result.candidates[0].id,name:'苯甲酸',status:'generated'}]}
  },run.request);
  const before=recommendationRequests;
  await page.reload();await page.getByRole('region',{name:'反应条件比较',exact:true}).waitFor();
  assert.equal(await page.locator('.recommendation-panel').count(),0);
  assert.equal(recommendationRequests,before,'Fixed conditions must not mount substrate scoring');
  assert.equal(await page.getByRole('region',{name:'固定底物组合',exact:true}).locator('tbody tr').count(),3);
  assert.match(await page.getByRole('region',{name:'固定底物组合处理进度'}).innerText(),/1\/1 套固定底物组合/);
  assert.match(await matrix.innerText(),/固定底物A \+ 固定底物B \+ 苯甲酸/);
  assert.equal(await page.getByRole('region',{name:'实验条件总览'}).locator('tbody tr').count(),6);
  assert.match(await page.locator('.scheme-card').innerText(),/尚未生成逐条件的量化分数/);
  for(const width of [1440,390]){await page.setViewportSize({width,height:1000});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});
