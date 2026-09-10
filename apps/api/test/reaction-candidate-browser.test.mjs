import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {prepareReactionCandidates} from '../src/services/reaction-candidate-service.mjs';
test('chat displays candidate structures and exports labelled reaction SVG',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const cards=await prepareReactionCandidates([{title:'合成测试候选',reactants:[{name:'乙酸',smiles:'CC(=O)O'},{name:'乙醇',smiles:'CCO'}],product:{name:'乙酸乙酯',smiles:'CCOC(C)=O'},basis:'hypothesis',rationale:'软件测试样例，不是实验结果。',evidence:[],uncertainties:['反应可行性未验证'],validationPlan:['核对结构'],missingInformation:[]}]);
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1200,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(value=>sessionStorage.setItem('reaction-card-fixture',value),JSON.stringify(cards));
 await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html`);
 await page.getByRole('heading',{name:'合成测试候选'}).waitFor();assert.equal(await page.locator('.reaction-candidate img').count(),3);
 await page.waitForFunction(()=>[...document.querySelectorAll('.reaction-candidate img')].every(img=>img.complete&&img.naturalWidth>0));
 const download=page.waitForEvent('download');await page.getByRole('button',{name:'导出反应示意图（SVG）',exact:true}).click();const file=await download;const svg=await readFile(await file.path(),'utf8');assert.match(svg,/not an observed reaction/);assert.match(svg,/<svg/);
 await page.setViewportSize({width:390,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
 await page.locator('.reaction-candidate').screenshot({path:'/tmp/auto-r-reaction-candidate.png'});
 }finally{await browser?.close();await server.close();}
});
