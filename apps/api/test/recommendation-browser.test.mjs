import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {CONTINUOUS_DIMENSIONS,normalizeContinuousAssessment} from '../src/services/recommendation-continuous.mjs';
import {molarPriceSummaries} from '../src/services/procurement-molar.mjs';
import {dimensionDisplay} from '../../web/src/v2/recommendation-score-display.ts';

test('partial-score display respects rejected criteria, legacy scales and true zero scores',()=>{
 const partial={key:'evidence',score:null,basis:'analogy',range:[17,67],criteria:['a','b','c','d'].map((key,i)=>({key,max:25,score:[6,11,null,null][i]}))};
 assert.deepEqual(dimensionDisplay(partial,100),{kind:'partial',value:17,range:[17,67],assessed:2,total:4});
 assert.equal(dimensionDisplay({...partial,score:0},100).kind,'complete');
 assert.equal(dimensionDisplay(partial,4).kind,'unknown');
 assert.equal(dimensionDisplay({...partial,basis:'unknown'},100).kind,'unknown');
 assert.equal(dimensionDisplay({...partial,key:'safety',range:[0,100]},100).kind,'unknown');
 assert.equal(dimensionDisplay({...partial,criteria:partial.criteria.map(p=>({...p,score:null})),range:[0,100]},100).kind,'unknown');
 assert.equal(dimensionDisplay({...partial,criteria:partial.criteria.map(p=>({...p,key:'duplicate'}))},100).kind,'unknown');
 assert.equal(dimensionDisplay({...partial,criteria:partial.criteria.map(p=>({...p,score:26}))},100).kind,'unknown');
});

test('saved partial evidence remains visible as a known subtotal with bounds, never an imputed full score',
 {skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:60000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});let browser;
 try{
  const candidates=Array.from({length:12},(_,i)=>({id:`P${i}`,name:`部分证据底物 ${i+1}`,canonicalSmiles:'CO',scoringTarget:{status:'resolved',contextKey:'G',fixedReactants:[]}}));
  const assessments=candidates.map((c,i)=>normalizeContinuousAssessment(c,{dimensions:CONTINUOUS_DIMENSIONS.filter(d=>['evidence','feasibility','information','novelty'].includes(d.key)).map(d=>({key:d.key,basis:'analogy',reason:'Software fixture for saved partial evidence.',assumptions:['Synthetic analogy, not chemistry'],criteria:d.criteria.map((k,j)=>({key:k.key,score:d.key==='evidence'?(i===11?null:j===0?6:j===1?11:null):d.key==='novelty'&&j===3?null:17.5,reason:'Synthetic saved criterion with explicit assumption.',sourceIds:[]}))}))},[]));
  const before=JSON.stringify(assessments);
  const run={id:'PARTIAL',status:'completed',input:{origin:{kind:'scheme',id:'S'},settings:{currency:'CNY'},candidates,requirements:[]},result:{scale:100,assessments,portfolio:{selectedIds:[],decisions:[],cost:null},online:[]},observations:[]};
  await server.listen();browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1280,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/**',route=>{const p=new URL(route.request().url()).pathname;return route.fulfill({json:p.endsWith('/recommendations')?{runs:[{id:run.id,status:'completed',created_at:'2026-10-25'}]}:p.endsWith('/procurement')?{quotes:[]}:run});});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/recommendation.html`);
  const chart=page.locator('.priority-charts svg');await chart.waitFor();
  assert.equal(await chart.locator('circle[data-dimension="evidence"][data-score-kind="partial"]').count(),11);
  assert.equal(await chart.locator('circle[data-dimension="evidence"][data-score]').count(),0);
  assert.equal(await chart.locator('[data-series="P11"] circle[data-dimension="evidence"]').count(),0);
  const point=chart.locator('[data-series="P0"] circle[data-dimension="evidence"]');
  assert.equal(await point.getAttribute('data-known-score'),'17');assert.equal(Number(await point.getAttribute('cx')),360-(60+180*.17));
  assert.match(await point.textContent(),/已评 2\/4 项/);assert.match(await point.textContent(),/17–67\/100/);
  assert.equal(await point.getAttribute('data-range'),'17,67');
  assert.equal(await chart.locator('[data-score-range]').count(),0);
  const partialLink=chart.locator('[data-series="P0"] [data-score-link="evidence:feasibility"]');
  assert.equal(await chart.locator('[data-score-link="evidence:feasibility"]').count(),11);
  assert.equal(await partialLink.getAttribute('stroke-dasharray'),null);
  assert.equal(await partialLink.getAttribute('stroke'),await point.getAttribute('stroke'));
  assert.equal(await partialLink.getAttribute('x1'),await point.getAttribute('cx'));
  assert.equal(await partialLink.getAttribute('x2'),await chart.locator('[data-series="P0"] circle[data-dimension="feasibility"]').getAttribute('cx'));
  assert.equal(await chart.locator('[data-series="P0"] [data-score-link="feasibility:information"]').getAttribute('stroke-dasharray'),null);
  assert.equal(await chart.locator('[data-series="P0"] [data-score-link="information:novelty"]').getAttribute('stroke-dasharray'),null);
  assert.equal(await chart.locator('[data-score-link="novelty:safety"]').count(),0);
  await page.getByRole('button',{name:'六项评分',exact:true}).first().click();
  assert.match(await page.locator('.priority-score-details').innerText(),/证据支持：17–67 \/ 100 · 已评 2\/4 项/);
  await chart.screenshot({path:'/tmp/auto-r-priority-partial-evidence.png'});
  const dl=page.waitForEvent('download');await page.getByRole('button',{name:'总览 SVG',exact:true}).click();const svg=await readFile(await(await dl).path(),'utf8');assert.match(svg,/data-known-score="17"/);assert.match(svg,/data-range="17,67"/);
  assert.equal(JSON.stringify(assessments),before);assert.ok(assessments.every(a=>a.score===null));
  await page.setViewportSize({width:390,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});

test('continuous chart retains eleven substrates, decimal coordinates, criterion details and molar source links',
 {skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:60000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});let browser;
 try{
  const candidates=Array.from({length:11},(_,i)=>({id:`C${i}`,name:`连续评分测试底物 ${i+1}`,canonicalSmiles:'CCO',scoringTarget:{status:'resolved',contextKey:'G',fixedReactants:[]}}));
  const assessments=candidates.map((c,i)=>normalizeContinuousAssessment(c,{dimensions:CONTINUOUS_DIMENSIONS.filter(d=>d.key!=='cost').map(d=>({key:d.key,basis:'direct',reason:'Synthetic criterion assessment, not chemistry.',sourceIds:['S'],assumptions:[],missing:[],criteria:d.criteria.map(k=>({key:k.key,score:17.125+i/10,reason:'Synthetic interpolation between reference anchors.',sourceIds:['S']}))}))},[{id:'S',kind:'full-text'}]));
  const molarPrices=await molarPriceSummaries(candidates.slice(0,1),[{smiles:'CCO',cas:'64-17-5',amount:46.069,unit:'g',price:100,currency:'CNY',supplier:'测试供应商',form:'neat',purity:'99%',date:new Date().toISOString().slice(0,10),url:'https://example.com/quote'}],[],{currency:'CNY'});
  const run={id:'CONTINUOUS',status:'completed',input:{origin:{kind:'scheme',id:'S'},settings:{currency:'CNY'},candidates,requirements:[]},result:{scale:100,assessments,molarPrices,portfolio:{selectedIds:[],decisions:[],cost:null},online:[]},observations:[]};
  await server.listen();browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/**',route=>{const path=new URL(route.request().url()).pathname;return route.fulfill({json:path.endsWith('/recommendations')?{runs:[{id:run.id,status:'completed',created_at:'2026-10-25'}]}:path.endsWith('/procurement')?{quotes:[]}:run});});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/recommendation.html`);
  const chart=page.locator('.priority-charts svg');await chart.waitFor();assert.equal(await chart.locator('[data-series]').count(),11);
  // Match the real nesting where the scheme's three-column CSS used to collapse columns 4–5.
  await page.locator('main').evaluate(el=>el.classList.add('scheme-card'));
  const assessmentTable=page.locator('.priority-assessment-table table');
  const widths=await assessmentTable.locator('thead th').evaluateAll(cells=>cells.map(c=>c.getBoundingClientRect().width));
  assert.equal(widths.length,5);assert.ok(widths.every(w=>w>55),JSON.stringify(widths));
  const summaryRow=assessmentTable.locator('.priority-summary-row').first();
  const collapsedHeight=(await summaryRow.boundingBox()).height;
  assert.ok(collapsedHeight<220,`Summary row unexpectedly tall: ${collapsedHeight}`);
  const point=chart.locator('[data-series="C0"] circle[data-dimension="evidence"]');assert.equal(await point.getAttribute('data-score'),'68.5');near(Number(await point.getAttribute('cx')),360-(60+180*.685));assert.match(await point.textContent(),/69\/100/);assert.equal(await chart.locator('circle[data-dimension="cost"]').count(),0);
  await page.getByText('六项评分',{exact:true}).first().click();assert.ok(await page.getByText(/17.13 \/ 25/).count()>0);
  const detailCell=assessmentTable.locator('.priority-details-row>td');
  assert.equal(await detailCell.getAttribute('colspan'),'5');
  assert.ok((await detailCell.boundingBox()).width>(await assessmentTable.boundingBox()).width*.95);
  assert.ok(Math.abs((await summaryRow.boundingBox()).height-collapsedHeight)<2);
  assert.equal(await summaryRow.getByRole('button').getAttribute('aria-expanded'),'true');
  await detailCell.screenshot({path:'/tmp/auto-r-priority-expanded-details.png'});
  await summaryRow.getByRole('button').click();assert.equal(await detailCell.count(),0);
  assert.equal(await summaryRow.getByRole('button').getAttribute('aria-expanded'),'false');
  assert.ok(await summaryRow.getByRole('checkbox').isChecked());
  const price=page.getByRole('region',{name:'底物摩尔单价',exact:true});assert.match(await price.innerText(),/0.1 CNY\/mmol/);await price.getByText(/原始报价与换算/).click();assert.equal(await price.getByRole('link',{name:'查看报价原网页'}).getAttribute('href'),'https://example.com/quote');
  assert.doesNotMatch(await page.getByRole('region',{name:'成本数据状态'}).innerText(),/计划用量/);
  const download=page.waitForEvent('download');await page.getByRole('button',{name:'总览 SVG',exact:true}).click();const svg=await readFile(await(await download).path(),'utf8');assert.match(svg,/data-score="68.5"/);assert.match(svg,/69\/100/);
  await page.setViewportSize({width:390,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
 function near(a,b){assert.ok(Math.abs(a-b)<1e-8);}
});
import {PRIORITY_DIMENSIONS,normalizeAssessment} from '../src/services/recommendation-policy.mjs';
import {DEFAULT_LAB} from '../src/services/procurement-policy.mjs';
import {recommendationCompoundSummary} from '../src/services/recommendation-chemistry.mjs';
import {collectReactionCandidates,collectionScoringCandidates,collectionCsv,decorateScoringTargets} from '../src/services/reaction-candidate-collection.mjs';
import {parseQuotationText} from '../src/services/procurement-extraction.mjs';
import {compareSupplierOffers} from '../src/services/procurement-comparison.mjs';

test('mixed exploration axes display separate groups, stable references and a baseline in both charts',
 {skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:60000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});let browser;
 try{
  const mol=(name,canonicalSmiles)=>({name,canonicalSmiles}),fixed=mol('苯磺酰叠氮','[N-]=[N+]=NS(=O)(=O)c1ccccc1'),alkene=mol('苯乙烯','C=Cc1ccccc1'),acid=mol('乙酸','CC(=O)O');
  const candidates=await decorateScoringTargets([{id:'baseline',reactants:[fixed,alkene,acid]},{id:'acid',reactants:[fixed,alkene,mol('苯甲酸','O=C(O)c1ccccc1')]},{id:'alkene',reactants:[fixed,mol('对甲氧基苯乙烯','C=Cc1ccc(OC)cc1'),acid]}]);
  const assessments=candidates.map(c=>normalizeAssessment(c,{dimensions:PRIORITY_DIMENSIONS.filter(d=>d.key!=='cost').map(d=>({key:d.key,score:3,basis:'rule',reason:'Software-only comparison fixture',assumptions:['Unverified fixture']}))}));
  const run={id:'GROUPS',status:'completed',current:true,input:{origin:{kind:'scheme',id:'S'},settings:DEFAULT_LAB,requirements:[],candidates},result:{assessments,portfolio:{selectedIds:candidates.map(c=>c.id),decisions:[],cost:null},online:[]},observations:[]};
  run.chemicalSummary=await recommendationCompoundSummary(run);
  await server.listen();browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1250,height:1000}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/**',route=>{const p=new URL(route.request().url()).pathname;return route.fulfill({json:p.endsWith('/recommendations')?{runs:[{id:run.id,status:'completed',created_at:'2026-10-23'}]}:p.endsWith('/procurement')?{quotes:[]}:run});});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/recommendation.html`);
  const selector=page.getByLabel('比较组 · 固定反应物',{exact:true}),table=page.getByRole('table').filter({hasText:'优先级／区间'}),chart=page.locator('.priority-charts svg').first();
  await selector.waitFor();assert.equal(await selector.locator('option').count(),2);
  const acidGroup=candidates.find(c=>c.name==='苯甲酸').scoringTarget.contextKey,alkeneGroup=candidates.find(c=>c.name==='对甲氧基苯乙烯').scoringTarget.contextKey;
  await selector.selectOption(acidGroup);
  assert.equal(await table.locator('tbody tr').count(),2);assert.match(await table.innerText(),/乙酸/);assert.match(await table.innerText(),/苯甲酸/);assert.doesNotMatch(await table.innerText(),/对甲氧基/);
  assert.match(await chart.textContent(),/乙酸/);assert.match(await chart.textContent(),/苯甲酸/);assert.doesNotMatch(await chart.textContent(),/对甲氧基/);
  const acidRef=`C${assessments.findIndex(a=>a.name==='苯甲酸')+1}`;assert.match(await table.innerText(),new RegExp(acidRef+' · 苯甲酸'));
  await page.locator('.priority-charts').screenshot({path:'/tmp/auto-r-comparison-acids.png'});
  await selector.selectOption(alkeneGroup);assert.match(await table.innerText(),/苯乙烯/);assert.match(await table.innerText(),/对甲氧基/);assert.doesNotMatch(await table.innerText(),/苯甲酸/);assert.doesNotMatch(await chart.textContent(),/苯甲酸/);
  await selector.selectOption(acidGroup);assert.match(await table.innerText(),new RegExp(acidRef+' · 苯甲酸'));
  const dl=page.waitForEvent('download');await page.getByRole('button',{name:'总览 SVG',exact:true}).click();const svg=await readFile(await(await dl).path(),'utf8');assert.match(svg,/苯甲酸/);assert.doesNotMatch(svg,/对甲氧基/);
  await page.setViewportSize({width:390,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
  run.status='running';run.checkpoint={progress:{total:20,processed:4,batches:6,completedBatches:1,splits:3,currentNames:['甲醇','苯硫酚'],round:2}};
  await page.reload();const progress=page.getByRole('region',{name:'评分进度',exact:true});await progress.waitFor();
  assert.match(await progress.innerText(),/已处理 4\/20/);assert.match(await progress.innerText(),/已根据输入大小自动拆分/);assert.match(await progress.innerText(),/甲醇、苯硫酚/);
  assert.equal(await progress.getByRole('progressbar').getAttribute('value'),'4');
  run.checkpoint.progress={...run.checkpoint.progress,concurrency:4,activeBatches:[{key:'0',names:['甲醇'],round:2,stage:'retrieving'},{key:'4',names:['苯硫酚'],round:1,stage:'waiting-capacity'}]};
  await page.reload();await progress.waitFor();assert.match(await progress.innerText(),/最多 4 批并行/);assert.match(await progress.innerText(),/补查相关证据/);assert.match(await progress.innerText(),/等待模型空闲/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await progress.screenshot({path:'/tmp/auto-r-priority-parallel.png'});
  run.checkpoint.progress.stage='prices';run.checkpoint.progress.pricesProcessed=2;run.checkpoint.progress.pricesTotal=8;
  await page.reload();await progress.waitFor();assert.match(await progress.innerText(),/正在查询公开报价：2\/8/);assert.doesNotMatch(await progress.innerText(),/等待模型空闲/);
  run.status='failed';run.error='测试中断';await page.reload();await progress.waitFor();assert.doesNotMatch(await progress.innerText(),/正在评估/);assert.match(await progress.innerText(),/4\/20/);
  assert.ok(await page.getByRole('button',{name:'继续／重试',exact:true}).isEnabled());
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});

test('three comparable suppliers show median and clickable original webpages with evidence',
 {skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:60000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});let browser;
 try{
  const rows=[80,100,120].map((price,i)=>({name:'苯胺',cas:'62-53-3',supplier:`软件测试供应商 ${i+1}`,sku:`A${i}`,form:'neat',purity:'99%',concentration:'',amount:500,unit:'ml',price,currency:'CNY',country:'CN',shipsTo:'CN',date:'2026-10-23',url:`https://supplier${i+1}.example/product`,status:'unverified',kind:'quote',source:{observedAt:'2026-10-23T00:00:00Z',excerpt:`测试引用 ${price} CNY / 500 mL`}}));
  const comparison=compareSupplierOffers(rows,{currency:'CNY'});
  await server.listen();browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1300,height:1000}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/**',route=>{const p=new URL(route.request().url()).pathname;return route.fulfill({json:p.endsWith('/lookup')?{id:'L',rows,comparison,attempts:[]}:p.endsWith('/recommendations')?{runs:[]}:p.endsWith('/procurement')?{quotes:[]}:{settings:{...DEFAULT_LAB,country:'CN'},projectRevision:0,labRevision:0,inherited:false}});});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/recommendation.html`);await page.getByText('所在地、预算、库存与报价',{exact:true}).click();await page.getByLabel('CAS 或试剂名称',{exact:true}).fill('62-53-3');await page.getByRole('button',{name:'查找供应商报价',exact:true}).click();
  await page.getByText('参考中位价',{exact:false}).waitFor();assert.match(await page.getByText('参考中位价',{exact:false}).textContent(),/0.2 CNY\/mL/);
  const links=page.getByRole('link',{name:'查看报价原网页',exact:true});assert.equal(await links.count(),3);assert.equal(await links.first().getAttribute('href'),'https://supplier1.example/product');assert.equal(await links.first().getAttribute('target'),'_blank');
  await page.getByText('网页提取依据',{exact:true}).first().click();await page.getByText('测试引用 80 CNY / 500 mL',{exact:true}).first().waitFor();
  await page.locator('.quote-evidence').first().screenshot({path:'/tmp/auto-r-quote-sources.png'});
  await page.getByLabel('1 price',{exact:true}).fill('90');assert.equal(await page.getByText('参考中位价',{exact:false}).count(),0);assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});

test('procurement lookup reports failures and pasted quotes retain editable preview and confirmation',
 {skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:60000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});let browser;
 try{
  await server.listen();browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1400,height:1100}}),errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/**',route=>{
   const p=new URL(route.request().url()).pathname,body=route.request().method()==='POST'?route.request().postDataJSON():null;
   if(body)posts.push({p,body});
   if(p.endsWith('/lookup'))return route.fulfill({json:{id:'lookup',rows:[],attempts:[{url:'https://supplier.example/product',reason:'供应商限制自动读取此页面，请使用报价文件。'}]}});
   if(p.endsWith('/paste'))return route.fulfill({json:{id:'paste',...parseQuotationText(body.text)}});
   if(p.endsWith('/confirm'))return route.fulfill({json:{quotes:body.rows}});
   return route.fulfill({json:p.endsWith('/recommendations')?{runs:[]}:p.endsWith('/procurement')?{quotes:[]}:{settings:{...DEFAULT_LAB,country:'CN'},projectRevision:0,labRevision:0,inherited:false}});
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/recommendation.html`);
  await page.getByText('所在地、预算、库存与报价',{exact:true}).click();
  await page.getByLabel('CAS 或试剂名称',{exact:true}).fill('62-53-3');await page.getByRole('button',{name:'查找供应商报价',exact:true}).click();
  await page.getByText('本次未查到可用报价。',{exact:false}).waitFor();assert.equal(posts[0].body.identity,'62-53-3');
  await page.getByText('粘贴报价内容',{exact:true}).click();await page.getByLabel('报价内容',{exact:true}).fill('CAS：62-53-3\n名称：苯胺\n包装：500ml\n价格：68元');
  await page.getByRole('button',{name:'解析粘贴报价',exact:true}).click();await page.getByLabel('1 price',{exact:true}).waitFor();assert.equal(await page.getByLabel('1 price',{exact:true}).inputValue(),'68');
  await page.getByLabel('1 form',{exact:true}).fill('neat');await page.getByLabel('1 purity',{exact:true}).fill('99%');
  await page.screenshot({path:'/tmp/auto-r-procurement-lookup.png',fullPage:true});
  await page.getByRole('button',{name:'确认规格并保存',exact:true}).click();await page.getByLabel('1 price',{exact:true}).waitFor({state:'detached'});
  assert.equal(posts.at(-1).body.importId,'paste');assert.equal(posts.at(-1).body.rows[0].purity,'99%');assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});

test('full collection shows all saved proposals and submits conversation scoring with downloadable complete records',
 {skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:60000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});let browser;
 try{
  const mol=(name,smiles)=>({name,smiles,canonicalSmiles:smiles,status:'validated'});
  const collection=collectReactionCandidates(['CO','CSSC','CCO','CCCO','Sc1ccccc1'].map((s,i)=>({id:`J${i}`,sequence:i,state:'completed',message:'固定烯烃，推荐第三组分',result:{reactionCandidates:[{id:`R${i}`,reactants:[mol('固定烯烃','C=C'),mol(['甲醇','二甲基二硫','乙醇','丙醇','苯硫酚'][i],s)],product:mol('假设产物',s),basis:'hypothesis',structureStatus:'validated',evidence:[],uncertainties:[]}]}})));
  collection.scoringCandidates=await collectionScoringCandidates(collection);
  await server.listen();browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage(),errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/**',route=>{const p=new URL(route.request().url()).pathname;
   if(p.endsWith('/export'))return route.fulfill({body:collectionCsv(collection),headers:{'content-type':'text/csv','content-disposition':'attachment; filename="complete-recommendations.csv"'}});
   if(route.request().method()==='POST'){posts.push(route.request().postDataJSON());return route.fulfill({json:{id:'score'}});}
   return route.fulfill({json:p.includes('/recommendation-collections/')?collection:p.endsWith('/recommendations')?{runs:[]}:p.endsWith('/recommendations/score')?{id:'score',status:'queued',input:{candidates:[],settings:DEFAULT_LAB,requirements:[]},observations:[]}:p.endsWith('/procurement')?{quotes:[]}:{settings:DEFAULT_LAB,projectRevision:0,labRevision:0,inherited:true}});
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/recommendation.html?collection`);
  await page.getByRole('img',{name:'甲醇',exact:true}).waitFor();assert.equal(await page.getByRole('row').count(),6);assert.equal(await page.getByRole('img',{name:'二甲基二硫',exact:true}).count(),1);assert.deepEqual(posts,[]);
  const download=page.waitForEvent('download');await page.getByRole('link',{name:'下载完整清单（CSV，可用 Excel 打开）'}).click();assert.equal((await download).suggestedFilename(),'complete-recommendations.csv');
  await page.getByRole('button',{name:'评估当前候选',exact:true}).click();await page.getByText('等待评分',{exact:true}).waitFor();assert.equal(posts[0].kind,'conversation');assert.equal(posts[0].originId,'J');assert.deepEqual(errors,[]);
  await page.setViewportSize({width:390,height:900});await page.screenshot({path:'/tmp/auto-r-complete-recommendations.png',fullPage:true});
 }finally{await browser?.close();await server.close();}
});

test('scheme revisions keep one feedback and priority panel, with actions above conditions',
 {skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:60000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});let browser;
 try{
  await server.listen();browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage(),errors=[],warnings=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')warnings.push(m.text());});
  const scheme={id:'S',projectId:'P',version:1,status:'completed',stage:'complete',scopeCurrent:true,sourceWarnings:[],request:{screeningCount:1},history:[{id:'S',version:1,status:'completed'}],budget:{calls:1,tokens:100,maxCalls:12,maxTokens:100000},result:{summary:'测试方案',screenings:[{id:'row1',label:'R1',candidateId:'C1',purpose:'测试',difference:'测试条件',parameters:{temperature:{value:'25',unit:'°C',basis:'researcher',rationale:'测试',evidence:null}},prerequisites:[],warnings:[],constraintChecks:[]}]}};
  await page.route('**/api/**',route=>{const p=new URL(route.request().url()).pathname;if(route.request().method()==='POST')posts.push(p);return route.fulfill({json:p.includes('/research-schemes/')?scheme:p.endsWith('/recommendations')?{runs:[]}:p.endsWith('/procurement')?{quotes:[]}:{settings:DEFAULT_LAB,projectRevision:0,labRevision:0,inherited:true}});});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/recommendation.html?scheme`);
  const feedback=page.getByRole('heading',{name:'实验反馈与经验复用',exact:true}),priority=page.getByRole('heading',{name:'推荐优先级与预算',exact:true});await feedback.waitFor();await priority.waitFor();
  for(let i=0;i<6;i++){await page.getByRole('button',{name:'调整方案',exact:true}).click();assert.equal(await feedback.count(),1);assert.equal(await priority.count(),1);}
  assert.deepEqual(warnings,[]);assert.deepEqual(errors,[]);assert.deepEqual(posts,[]);
  await page.getByRole('button',{name:'调整方案',exact:true}).click();await page.getByLabel('希望调整什么？').fill('保留用户尚未提交的调整');
  const conditions=page.getByRole('region',{name:'实验条件总览',exact:true});
  assert.ok((await priority.boundingBox()).y<(await conditions.boundingBox()).y);assert.ok((await feedback.boundingBox()).y<(await conditions.boundingBox()).y);
  assert.ok((await page.getByLabel('希望调整什么？').boundingBox()).y<(await priority.boundingBox()).y);
  await page.getByRole('button',{name:'记录实验反馈',exact:true}).click();assert.equal(await page.getByLabel('希望调整什么？').inputValue(),'保留用户尚未提交的调整');assert.equal(await feedback.count(),1);assert.equal(await priority.count(),1);
  await page.screenshot({path:'/tmp/auto-r-scheme-panels-fixed.png',fullPage:true});
 }finally{await browser?.close();await server.close();}
});

test('recommendation UI renders intervals, correct C-label mapping, exports and project preferences',
 {skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:60000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});let browser;
 try{
  await server.listen();browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1250,height:1000}}),errors=[],posts=[];page.on('pageerror',e=>errors.push(e.message));
  const assessments=Array.from({length:8},(_,i)=>({candidateId:`C${i}`,name:`测试候选 ${i+1}`,canonicalSmiles:'CCO',categoryId:['芳香族','脂肪族','杂环','含氟'][i%4],categoryIds:[],weights:Object.fromEntries(PRIORITY_DIMENSIONS.map(d=>[d.key,d.weight])),score:i===0?null:75,range:i===0?[67.5,77.5]:[75,75],status:i===0?'interval':'estimated',executionStatus:'researcher-review',dimensions:PRIORITY_DIMENSIONS.map(d=>({key:d.key,score:i===0&&d.key==='safety'?null:3,basis:'rule',reason:'软件测试依据，不代表真实化学判断。',assumptions:['测试假设'],missing:i===0&&d.key==='safety'?['缺少核实资料']:[],sources:[]}))}));
  assessments[1].dimensions.find(d=>d.key==='cost').score=0;assessments[1].score=71.3;assessments[1].range=[71.3,71.3];
  const selected=assessments.map(a=>a.candidateId).reverse();const run={id:'R',status:'completed',current:true,input:{origin:{kind:'exploration',id:'E'},settings:DEFAULT_LAB,requirements:[],candidates:assessments.map(a=>({id:a.candidateId,name:a.name}))},result:{assessments,portfolio:{selectedIds:selected,decisions:selected.map(id=>({candidateId:id,reason:'测试选择理由'})),cost:null},online:[]},observations:[]};let prefs={settings:{...DEFAULT_LAB},projectRevision:0,labRevision:0,inherited:true};
  run.chemicalSummary=await recommendationCompoundSummary(run);
  run.preparation={requirements:[{candidateId:'C0',name:'测试乙醇',cas:'64-17-5',smiles:'CCO',amount:.05,unit:'mmol',form:'',purity:'',concentration:'',scopeComplete:false,source:{screeningLabel:'R1'}}],nextSteps:['公开查价未开启；可上传报价。']};
  run.result.portfolio.cost={complete:false,purchaseTotal:0,consumptionTotal:null,currency:'USD',pricedLines:0,missing:[]};
  run.result.costEstimates=[{candidateId:'C0',consumptionSubtotal:1.25,currency:'USD',covered:1,required:2,allListedPriced:false,missing:['测试缺项']}];
  assessments[0].dimensions.find(d=>d.key==='safety').provisional=true;
  await page.route('**/api/**',async route=>{const url=new URL(route.request().url()),p=url.pathname;if(route.request().method()==='POST'){posts.push({p,body:route.request().postDataJSON()});if(p.endsWith('procurement-settings'))prefs={...prefs,settings:posts.at(-1).body.settings,projectRevision:1,inherited:false};}
   return route.fulfill({json:p.endsWith('procurement-settings')?prefs:p.endsWith('/procurement')?{quotes:[{id:'Q',name:'测试乙醇',cas:'64-17-5',smiles:'CCO',form:'neat',purity:'99%',concentration:'',unit:'g',status:'confirmed'}]}:p.endsWith('/recommendations')?{runs:[{id:'R',status:'completed',created_at:'2026-10-22T00:00:00Z'}]}:run});});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/recommendation.html`);await page.getByText('推荐优先级与预算',{exact:true}).waitFor();await page.getByRole('img',{name:'底物六项评分与独立化合物占比'}).waitFor();
  const summary=page.getByRole('region',{name:'推荐化合物分类汇总',exact:true});assert.match(await summary.innerText(),/8 条入选推荐 → 1 个独立化合物/);assert.match(await summary.innerText(),/醇：1/);assert.equal(await summary.locator('tbody tr').count(),1);assert.match(await summary.innerText(),/C8 \/ C7/);
  assert.match(await page.getByRole('table').filter({hasText:'优先级／区间'}).innerText(),/C1 · 测试候选 1/);const chart=page.locator('.priority-charts svg').first();
  assert.equal(await page.locator('.priority-charts svg').count(),1);assert.equal(await chart.locator('[data-axis]').count(),6);assert.equal(await chart.locator('[data-series]').count(),8);
  const legend=chart.locator('[aria-label="底物颜色图例"]');assert.equal(await legend.count(),1);
  const pie=chart.locator('[aria-label="独立化合物饼图"]');assert.equal(await pie.locator('[data-compound]').count(),1);assert.equal(Number(await pie.locator('[data-compound]').getAttribute('data-share')),1);
  const colors=[];for(let i=0;i<8;i++)colors.push(await chart.locator('[data-series="C'+i+'"] circle').first().getAttribute('fill'));assert.equal(new Set(colors).size,8);
  assert.equal(await chart.locator('[data-series="C0"] circle').count(),5);assert.equal(await chart.locator('[data-series="C0"] [data-score-link]').count(),3);assert.equal(await chart.locator('[data-series="C1"] [data-score-link]').count(),5);
  const dots=await chart.locator('circle[data-dimension]').evaluateAll(nodes=>nodes.map(n=>({key:n.getAttribute('data-dimension'),score:Number(n.getAttribute('data-score')),x:Number(n.getAttribute('cx')),y:Number(n.getAttribute('cy'))})));
  assert.equal(dots.filter(d=>d.score===0).length,1);
  for(const dot of dots){const angle=-Math.PI+PRIORITY_DIMENSIONS.findIndex(d=>d.key===dot.key)*Math.PI/5;assert.ok(Math.abs(dot.x-360-(60+45*dot.score)*Math.cos(angle))<1e-8);assert.ok(Math.abs(dot.y-350-(60+45*dot.score)*Math.sin(angle))<1e-8);}
  await page.locator('.priority-chart-selector summary').click();await page.getByRole('button',{name:'清空图中选择',exact:true}).click();assert.equal(await chart.locator('[data-series]').count(),0);
  await page.getByRole('button',{name:'全选本组',exact:true}).click();assert.equal(await chart.locator('[data-series]').count(),8);
  await page.getByLabel('图中展示 测试候选 2',{exact:true}).uncheck();assert.equal(await chart.locator('[data-series]').count(),7);assert.equal(await chart.locator('[data-series="C2"] circle').first().getAttribute('fill'),colors[2]);
  await page.reload();await chart.waitFor();assert.equal(await chart.locator('[data-series]').count(),7);await page.locator('.priority-chart-selector summary').click();assert.equal(await page.getByLabel('图中展示 测试候选 2',{exact:true}).isChecked(),false);
  await page.getByLabel('搜索底物',{exact:true}).fill('候选 8');assert.equal(await page.locator('.priority-chart-options input').count(),1);await page.getByLabel('搜索底物',{exact:true}).fill('');
  await page.getByRole('button',{name:'全选本组',exact:true}).click();await page.locator('.priority-chart-selector summary').click();
  const dl=page.waitForEvent('download');await page.getByRole('button',{name:'总览 SVG',exact:true}).click();const download=await dl;assert.match(download.suggestedFilename(),/overview.*\.svg/);const svg=await readFile(await download.path(),'utf8');assert.match(svg,/底物颜色图例/);assert.match(svg,/缺分留空并断线/);
  const pngPromise=page.waitForEvent('download');await page.getByRole('button',{name:'总览 PNG',exact:true}).click();assert.match((await pngPromise).suggestedFilename(),/overview.*\.png/);
  await chart.screenshot({path:'/tmp/auto-r-six-axis-chart.png'});
  assert.ok((await page.getByText('待匹配可用报价',{exact:false}).count())>0);assert.ok((await page.getByText('已匹配 1/2 条投料用量',{exact:false}).count())>0);
  await page.getByText('所在地、预算、库存与报价',{exact:true}).click();assert.equal(await page.getByLabel('所需数量',{exact:true}).inputValue(),'0.05');await page.getByLabel('试剂规格',{exact:true}).selectOption('Q');assert.equal(await page.getByLabel('单位',{exact:true}).inputValue(),'mmol');await page.getByLabel('国家／地区',{exact:true}).fill('NZ');await page.getByLabel('预算币种',{exact:true}).selectOption('CNY');await page.getByLabel('新增采购预算（可选）',{exact:true}).fill('500');await page.getByRole('button',{name:'保存设置',exact:true}).click();await page.getByText('已保存',{exact:true}).waitFor();assert.equal(posts.at(-1).body.settings.country,'NZ');assert.equal(posts.at(-1).body.settings.currency,'CNY');assert.equal(posts.at(-1).body.settings.budget,500);
  await page.getByText('所在地、预算、库存与报价',{exact:true}).click();await page.screenshot({path:'/tmp/auto-r-recommendation-desktop.png',fullPage:true});await page.setViewportSize({width:390,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'/tmp/auto-r-recommendation-mobile.png',fullPage:true});assert.deepEqual(errors,[]);
  const structures=['CCO','OCC','CCCO','CCCCO','CC(=O)O','CC(=O)O','CCCO','CCO'];assessments.forEach((a,i)=>a.canonicalSmiles=structures[i]);run.chemicalSummary=await recommendationCompoundSummary(run);await page.setViewportSize({width:1250,height:1000});await page.reload();await page.getByText('8 条入选推荐 → 4 个独立化合物。',{exact:true}).waitFor();assert.equal(await pie.locator('[data-compound] path').count(),4);assert.deepEqual(await pie.locator('[data-compound]').evaluateAll(nodes=>nodes.map(n=>Number(n.getAttribute('data-share')))),[.25,.25,.25,.25]);await chart.screenshot({path:'/tmp/auto-r-six-axis-mixed.png'});await page.screenshot({path:'/tmp/auto-r-recommendation-pie-mixed.png',fullPage:true});
 }finally{await browser?.close();await server.close();}
 });
