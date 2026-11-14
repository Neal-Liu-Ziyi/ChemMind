import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {chromium} from 'playwright';
import {collectReactionCandidates,collectionScoringCandidates} from '../src/services/reaction-candidate-collection.mjs';
import {assembleRecommendations} from '../src/services/recommendation-assembly.mjs';
import {createSelectionLock} from '../src/services/recommendation-selection-lock.mjs';
import {normalizeAssessment,PRIORITY_DIMENSIONS} from '../src/services/recommendation-policy.mjs';
import {DEFAULT_LAB} from '../src/services/procurement-policy.mjs';

test('inline project checklist compiles exactly selected entries and retains downloadable results on reload',
 {skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:60000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});let browser;
 try{
  const mol=(name,smiles)=>({name,smiles,canonicalSmiles:smiles,status:'validated'});
  const collection=collectReactionCandidates(['CO','CCO','CCCO'].map((s,i)=>({id:`J${i}`,sequence:i,state:'completed',message:'推荐第三组分',result:{reactionCandidates:[{id:`R${i}`,reactants:[mol('固定烯烃','C=C'),mol(['甲醇','乙醇','丙醇'][i],s)],variableReactantIndices:[1],product:{name:`候选产物${i}`,smiles:'',canonicalSmiles:null,status:'missing'},basis:'hypothesis',evidence:[],uncertainties:[]}]}})));
  collection.records.push(...collectReactionCandidates(['mechanism','control'].map((recordKind,i)=>({id:`B${i}`,sequence:10+i,state:'completed',message:'前面推荐的机理与对照',result:{reactionCandidates:[{id:`B${i}`,title:i?'缺组分对照':'竞争机理路径',recordKind,reactants:[{name:'未指定烯烃'},{name:'未指定醇'}],product:{name:'预测产物'},rationale:'待验证的设想',uncertainties:[]}]}}))).records);
  collection.total=5;collection.occurrenceCount=5;
  Object.assign(collection,{scope:'project',snapshotHash:'v1',suggestedIds:[],assemblies:[],contract:{language:'zh'}});collection.scoringCandidates=await collectionScoringCandidates(collection);
 const posts=[],previews=new Map(),schemes=new Map(),scores=new Map(),generated=[],errors=[];
  await server.listen();browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1250,height:1000}});
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/**',async route=>{
   const u=new URL(route.request().url()),p=u.pathname;
   if(p.endsWith('/context')){
    const body=route.request().postDataJSON();assert.equal(body.snapshotHash,'v1');
    collection.scoringCandidates=await collectionScoringCandidates(collection,[body]);collection.snapshotHash='v2';return route.fulfill({json:{linked:true}});
   }
   if(p.endsWith('/assemble')){
    const body=route.request().postDataJSON();posts.push(body);const result=assembleRecommendations(collection,body.selectedIds),id=`A${posts.length}`;
    result.selectionLock=createSelectionLock(result.candidates);
    const brief={id,createdAt:'2026-10-23T01:00:00Z',...result.assembly};collection.assemblies.push(brief);previews.set(id,{result,sourceWarnings:[]});return route.fulfill({status:201,json:brief});
   }
   if(p.endsWith('/generate')){
    const id=p.split('/').at(-2),saved=previews.get(id),schemeId=`SCHEME-${id}`;assert.equal(route.request().postDataJSON().confirmationHash,saved.result.selectionLock.hash);generated.push(id);saved.schemeId=schemeId;collection.assemblies.find(a=>a.id===id).schemeId=schemeId;
    const result=structuredClone(saved.result);result.screenings.forEach(s=>{s.parameters.temperature={value:'25',unit:'°C',basis:'transfer-proposal',rationale:'软件测试示例，未验证',evidence:null};});
    schemes.set(schemeId,{id:schemeId,version:1,status:'completed',stage:'complete',scopeCurrent:true,sourceWarnings:[],request:{screeningCount:result.candidates.length,selectionMode:'all-selected'},history:[],budget:{calls:4,tokens:100,maxCalls:20,maxTokens:360000},result});
    const assessments=result.candidates.map(c=>normalizeAssessment(c,{dimensions:PRIORITY_DIMENSIONS.map(d=>({key:d.key,score:3,basis:'rule',reason:'Software fixture',assumptions:['Unverified fixture']}))}));
    scores.set(schemeId,{id:schemeId,status:'completed',current:true,input:{origin:{kind:'scheme',id:schemeId},settings:DEFAULT_LAB,requirements:[],candidates:result.candidates},result:{assessments,portfolio:{selectedIds:result.candidates.map(c=>c.id),decisions:[],cost:null},online:[]},observations:[]});
    return route.fulfill({status:202,json:{schemeId,status:'queued'}});
   }
   if(p.endsWith('/workbook'))return route.fulfill({body:'xlsx fixture',headers:{'content-type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}});
   if(p.includes('/research-schemes/'))return route.fulfill({json:schemes.get(p.split('/').at(-1))});
   if(p.endsWith('/recommendations'))return route.fulfill({json:{runs:[{id:u.searchParams.get('originId'),status:'completed',created_at:'2026-10-23'}]}});
   if(p.includes('/recommendations/'))return route.fulfill({json:scores.get(p.split('/').at(-1))});
   if(p.endsWith('/procurement'))return route.fulfill({json:{quotes:[]}});
   if(p.endsWith('/procurement-settings'))return route.fulfill({json:{settings:DEFAULT_LAB,projectRevision:0,labRevision:0,inherited:true}});
   if(p.endsWith('/export'))return route.fulfill({body:'xlsx fixture',headers:{'content-type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','content-disposition':'attachment; filename="selected-experiments.xlsx"'}});
   if(p.includes('/recommendation-assemblies/'))return route.fulfill({json:previews.get(p.split('/').at(-1))});
   assert.equal(u.searchParams.get('scope'),'project');return route.fulfill({json:collection});
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/recommendation.html?collection&select`);
  const compile=page.getByRole('button',{name:'保存并核对底物清单',exact:true});await compile.waitFor();assert.equal(await compile.isDisabled(),true);
  const branches=page.getByRole('region',{name:'机理分支与对照',exact:true});await branches.waitFor();
  assert.equal(await page.getByRole('checkbox',{name:/^选择 /}).count(),3);assert.match(await page.locator('.recommendation-collection-table').innerText(),/产物结构待明确，不影响已明确底物的评估/);
  const ethanolRecord=collection.scoringCandidates.find(c=>c.name==='乙醇').recordIds[0];
  await branches.getByRole('combobox').first().selectOption(ethanolRecord);await branches.getByRole('button',{name:'关联此反应背景'}).first().click();
  await branches.getByText(/由研究人员选择/).waitFor();
  await page.getByRole('checkbox',{name:'选择 乙醇',exact:true}).check();await compile.click();
  const preview=page.getByRole('region',{name:'所选方案预览',exact:true});await preview.getByRole('region',{name:'已保存底物清单',exact:true}).waitFor();assert.equal(generated.length,0);assert.match(await preview.innerText(),/固定烯烃/);assert.match(await preview.innerText(),/不是分子式/);
  await preview.getByRole('button',{name:'确认这份清单，生成条件与评分',exact:true}).click();
  const plan=page.getByRole('region',{name:'研究方案',exact:true});await plan.getByRole('img',{name:'底物六项评分与独立化合物占比',exact:true}).waitFor();
  assert.deepEqual(generated,['A1']);
  assert.equal(posts[0].scope,'project');assert.equal(posts[0].snapshotHash,'v2');assert.deepEqual(posts[0].selectedIds,[collection.scoringCandidates.find(c=>c.name==='乙醇').id]);
  await plan.getByRole('region',{name:'保留的机理与对照设想',exact:true}).waitFor();assert.equal(previews.get('A1').result.researchBranches.length,1);
  const conditions=plan.getByRole('region',{name:'实验条件总览',exact:true});assert.equal(await conditions.locator('tbody tr').count(),1);assert.match(await conditions.innerText(),/乙醇/);assert.doesNotMatch(await conditions.innerText(),/甲醇|丙醇/);assert.match(await conditions.innerText(),/25 °C/);
  const download=page.waitForEvent('download');await plan.getByRole('button',{name:'下载实验方案 Excel',exact:true}).click();assert.equal((await download).suggestedFilename(),'experiment-plan-v1.xlsx');
  await page.getByRole('button',{name:'全选',exact:true}).click();await compile.click();await preview.getByRole('button',{name:'确认这份清单，生成条件与评分',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('[aria-label="实验条件总览"] tbody tr').length===3);assert.equal(posts[1].selectedIds.length,3);assert.notEqual(posts[1].requestKey,posts[0].requestKey);
  await page.getByRole('button',{name:'取消全选',exact:true}).click();assert.equal(await compile.isDisabled(),true);
  await page.getByRole('checkbox',{name:'选择本组全部',exact:true}).check();assert.equal(await page.getByRole('checkbox',{name:/^选择 /}).count(),3);assert.equal(await compile.isDisabled(),false);
  // Simulate a pre-upgrade saved selection: it must offer a real continuation.
  collection.assemblies[0].schemeId=null;previews.get('A1').schemeId=null;
  await page.reload();await page.getByRole('button',{name:'查看 1/1 项整理结果',exact:true}).click();await page.getByRole('button',{name:'确认这份清单，生成条件与评分',exact:true}).click();await plan.getByRole('img',{name:'底物六项评分与独立化合物占比',exact:true}).waitFor();assert.equal(posts.length,2);
  await plan.locator('.priority-charts').screenshot({path:'/tmp/auto-r-selected-plan-charts.png'});
  await page.setViewportSize({width:390,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:'/tmp/auto-r-selected-recommendations.png',fullPage:true});assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});

test('parallel scheme progress shows named stages and preserves paused state',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:60000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});let browser;
 try{
  await server.listen();browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1100,height:850}});
  const run={id:'S',version:3,status:'running',stage:'selected-7:design-frame',scopeCurrent:true,sourceWarnings:[],request:{screeningCount:22,selectionMode:'all-selected'},history:[],budget:{calls:11,tokens:5000,maxCalls:112,maxTokens:2000000},result:{selectionProgress:{total:22,processed:6,generated:2,concurrency:2,items:[
   {candidateId:'C1',name:'甲醇',status:'generated',structureRepairs:[{name:'苯磺酰叠氮'}]},
   {candidateId:'C7',name:'1H-吲哚',status:'running',stage:'design-frame',stageStartedAt:new Date(Date.now()-61000).toISOString()},
   {candidateId:'C8',name:'二苯基膦氧化物',status:'running',stage:'provider-retry',stageStartedAt:new Date().toISOString()},
   {candidateId:'C9',name:'苯甲酸',status:'pending'}]}}};
  await page.route('**/api/**',route=>{if(route.request().url().endsWith('/control')){assert.equal(route.request().postDataJSON().action,'pause');run.status='paused';}return route.fulfill({json:run});});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/recommendation.html?scheme`);
  const progress=page.getByRole('region',{name:'所选底物处理进度'});await progress.waitFor();
  assert.match(await progress.innerText(),/最多同时处理 2 项/);assert.match(await progress.innerText(),/1H-吲哚 · 设计产物与对照/);
  assert.match(await progress.innerText(),/二苯基膦氧化物 · 接口限流/);assert.match(await progress.innerText(),/本阶段 1 分/);
  await progress.getByText('查看全部所选底物进度',{exact:true}).click();assert.match(await progress.innerText(),/甲醇 · 条件草稿已保存 · 已补全结构/);assert.match(await progress.innerText(),/苯甲酸 · 排队中/);
  await page.screenshot({path:'/tmp/auto-r-parallel-scheme-progress.png',fullPage:true});
  await page.getByRole('button',{name:'暂停方案',exact:true}).click();await page.getByRole('button',{name:'继续方案',exact:true}).waitFor();
  assert.doesNotMatch(await progress.innerText(),/本阶段/);assert.match(await progress.innerText(),/已暂停，进度已保存/);
  await page.setViewportSize({width:390,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }finally{await browser?.close();await server.close();}
});
