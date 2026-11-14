import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {prepareReactionCandidates} from '../src/services/reaction-candidate-service.mjs';
test('chat displays candidate structures and exports labelled reaction SVG',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const cards=await prepareReactionCandidates([{variableReactantIndices:[0],recordKind:'substrate',title:'合成测试候选',reactants:[{name:'乙酸',smiles:'CC(=O)O'},{name:'乙醇',smiles:'CCO'}],product:{name:'乙酸乙酯',smiles:'CCOC(C)=O'},basis:'hypothesis',rationale:'软件测试样例，不是实验结果。',evidence:[],uncertainties:['反应可行性未验证'],validationPlan:['核对结构'],missingInformation:[]}]);
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1200,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(value=>sessionStorage.setItem('reaction-card-fixture',value),JSON.stringify(cards));
 await page.addInitScript(()=>sessionStorage.setItem('reaction-review-fixture',JSON.stringify({candidateHash:'candidate-v1',contextHash:'current-context',canReview:true,reason:null,hypotheses:[],receipt:null,review:{title:'测试反应目标',reactants:[{name:'乙酸',smiles:'CC(=O)O'},{name:'乙醇',smiles:'CCO'}],product:{name:'乙酸乙酯',smiles:'CCOC(C)=O'},rationale:'仅为待验证目标。',reason:'',hypothesisIds:[]}})));
 await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html`);
 await page.getByRole('heading',{name:'推荐底物分类'}).waitFor();assert.match(await page.getByRole('region',{name:'推荐底物分类'}).innerText(),/羧酸.*乙酸/);
 await page.getByRole('heading',{name:'合成测试候选'}).waitFor();assert.equal(await page.locator('.reaction-candidate img').count(),3);
 await page.getByRole('heading',{name:'产物元素来源',exact:true}).waitFor();await page.getByText('产物的非氢元素均可在已列反应物中找到。',{exact:true}).waitFor();
 await page.waitForFunction(()=>[...document.querySelectorAll('.reaction-candidate img')].every(img=>img.complete&&img.naturalWidth>0));
 const download=page.waitForEvent('download');await page.getByRole('button',{name:'导出反应示意图（SVG）',exact:true}).click();const file=await download;const svg=await readFile(await file.path(),'utf8');assert.match(svg,/not an observed reaction/);assert.match(svg,/<svg/);
 await page.setViewportSize({width:390,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
 await page.locator('.reaction-candidate').screenshot({path:'/tmp/auto-r-reaction-candidate.png'});
 await page.getByRole('button',{name:'审阅并记录反应目标',exact:true}).click();
 await page.getByRole('heading',{name:'审阅反应目标',exact:true}).waitFor();
 await page.getByLabel('反应审阅说明',{exact:true}).fill('核对结构，仅记录待验证目标。');
 const save=page.getByRole('button',{name:'确认并记录反应目标',exact:true});assert.equal(await save.isDisabled(),true);
 await page.getByLabel('我确认将这些结构记录为待验证目标，而非已观测反应。',{exact:true}).check();
 await page.getByLabel('product-smiles',{exact:true}).fill('CCOC(=O)C');assert.equal(await save.isDisabled(),true);
 // Delay a recheck independently of the fixture response so stale context
 // remains visible while the current source binding is still being fetched.
 await page.evaluate(()=>{const original=window.fetch;window.fetch=async(...args)=>{if(String(args[0]).includes('/reaction-candidates/')&&!args[1]?.method){window.fetch=original;await new Promise(resolve=>{window.__finishReactionRecheck=resolve;});}return original(...args);};});
 await page.getByRole('button',{name:'重新核对当前上下文',exact:true}).click();
 await page.waitForFunction(()=>typeof window.__finishReactionRecheck==='function');
 assert.equal(await page.getByLabel('product-smiles',{exact:true}).isDisabled(),true);
 assert.equal(await save.isDisabled(),true);
 await page.evaluate(()=>window.__finishReactionRecheck());
 await page.waitForFunction(()=>!document.querySelector('input[aria-label="product-smiles"]').matches(':disabled'));
 assert.equal(await page.getByLabel('product-smiles',{exact:true}).inputValue(),'CCOC(=O)C');
 assert.equal(await save.isDisabled(),true);
 await page.getByLabel('我确认将这些结构记录为待验证目标，而非已观测反应。',{exact:true}).check();
 await page.locator('.research-proposal-review').screenshot({path:'/tmp/auto-r-reaction-target-review.png'});
 await save.click();await page.getByRole('link',{name:'RXN-fixture',exact:true}).waitFor();
 const submitted=JSON.parse(await page.evaluate(()=>sessionStorage.getItem('reaction-review-request')));assert.equal(submitted.candidateHash,'candidate-v1');assert.equal(submitted.contextHash,'current-context');assert.equal(submitted.review.product.smiles,'CCOC(=O)C');assert.equal(submitted.review.yieldPercent,undefined);assert.equal(submitted.researcherConfirmed,true);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
 const bad=await prepareReactionCandidates([{title:'缺少供体的测试候选',reactants:[{name:'氮源',smiles:'N'}],product:{name:'测试产物',smiles:'[13CH3]Br'},basis:'hypothesis',rationale:'软件负例。',evidence:[],uncertainties:[],validationPlan:[],missingInformation:[]}]);
 const missingPage=await browser.newPage({viewport:{width:390,height:850}});await missingPage.addInitScript(value=>sessionStorage.setItem('reaction-card-fixture',value),JSON.stringify(bad));await missingPage.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html`);
 await missingPage.getByText('已列反应物没有提供 C、Br。记录前需要补充原子供体或修正结构。',{exact:true}).waitFor();assert.match(await missingPage.locator('.reaction-element-audit').innerText(),/13C/);assert.ok(await missingPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await missingPage.locator('.reaction-element-audit').screenshot({path:'/tmp/auto-r-missing-element-source.png'});
 }finally{await browser?.close();await server.close();}
});
