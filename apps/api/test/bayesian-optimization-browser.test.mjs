import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {mkdir,readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {digest} from '../src/services/mcp-policy.mjs';
import {optimizationCatalogue,prepareOptimization,runPlatformOptimization,optimizationFiles,prepareOptimizationFeedback} from '../src/services/bayesian-optimization.mjs';

test('English optimization UI executes both numerical modes, rejects known combinations, records zero feedback and handles narrow layouts',{skip:process.env.RUN_BO_BROWSER_TESTS!=='1',timeout:90000},async()=>{
 const rows=Array.from({length:8},(_,i)=>({schemaVersion:'chemistry-final-v1',recordId:`r${i}`,identity:`experiment-${i}`,experimentId:`PL14-W${i+1}`,sourceHash:'fixture',sourceFile:'fixture.xlsx',sourceSheet:'Data',sourceRow:i+2,yieldCell:`D${i+2}`,section:'fixture:PL14',plate:'PL14',family:'fixture',yieldMethod:'NMR',yieldStatus:'recorded',yieldPercent:10+7*i,duplicateStatus:'',substrate1Raw:'CC',substrate1Smiles:'CC',substrate2Raw:'CO',substrate2Smiles:'CO',solvent:i<4?'DCE':'EA',ligand:`L${i%4+1}`,catalyst:'Cat'}));
 let dataset={id:'DATA-1',name:'Synthetic condition screen',data:rows,sha256:digest(rows),provenance:{kind:'experimental-results',fileHash:'fixture',schemaVersion:'chemistry-final-v1'}},datasets=[dataset],saved=[],feedback=0,imports=0;
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});let browser;
 try{await server.listen();browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});
  const page=await browser.newPage({viewport:{width:1440,height:1100}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/mcp/projects/P/**',async route=>{try{
   const url=new URL(route.request().url()),body=route.request().method()==='POST'?route.request().postDataJSON():null;
   if(url.pathname.endsWith('/datasets'))return route.fulfill({json:{datasets:datasets.map(d=>({id:d.id,name:d.name,rows:d.data.length,provenance:d.provenance}))}});
   if(url.pathname.endsWith('/optimization/feedback')){const task=saved.find(t=>t.id===body.taskId);const source=datasets.find(d=>d.id===task.input.datasetId);const prepared=prepareOptimizationFeedback(source,task,body);feedback++;dataset={id:`DATA-${datasets.length+1}`,name:prepared.name,data:prepared.rows,sha256:digest(prepared.rows),provenance:prepared.provenance};datasets.push(dataset);return route.fulfill({json:{dataset:{id:dataset.id,name:dataset.name},addedCount:prepared.addedCount}});}
   if(url.pathname.endsWith('/optimization')){const d=datasets.find(d=>url.pathname.includes(d.id));return route.fulfill({json:optimizationCatalogue(d)});}
   if(url.pathname.endsWith('/tasks')&&body){const d=datasets.find(d=>d.id===body.datasetId),binding=prepareOptimization(d,body.parameters);const result=await runPlatformOptimization(d,body.parameters,binding);const task={id:`TASK-${saved.length+1}`,status:'completed',created_at:new Date().toISOString(),input:{...body,datasetHash:d.sha256},result:{...result,artifacts:optimizationFiles(result).map((f,i)=>({id:`artifact-${saved.length+1}-${i}`,name:f.name,...f}))}};saved.unshift(task);return route.fulfill({json:task});}
   if(url.pathname.endsWith('/tasks'))return route.fulfill({json:{tasks:saved}});
   if(url.pathname.includes('/tasks/'))return route.fulfill({json:saved.find(t=>url.pathname.endsWith(t.id))});
   if(url.pathname.includes('/artifacts/')){const artifact=saved.flatMap(t=>t.result.artifacts).find(a=>url.pathname.endsWith(a.id));return route.fulfill({body:artifact.text,contentType:artifact.mediaType,headers:{'Content-Disposition':`attachment; filename="${artifact.name}"`}});}
   if(url.pathname.endsWith('/preview'))return route.fulfill({json:{report:{totalRows:8,reviewRows:0,duplicateRows:0}}});
   if(url.pathname.endsWith('/import')){imports++;return route.fulfill({json:{dataset}});}
   return route.fulfill({status:404,json:{error:'Unmatched fixture route'}});
  }catch(error){return route.fulfill({status:error.status||400,json:{error:error.message}});}});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/bayesian-optimization.html`);
  await page.getByRole('button',{name:'Run historical replay',exact:true}).waitFor();
  await page.getByLabel('Repeated starts',{exact:true}).fill('5');
  await page.getByRole('button',{name:'Run historical replay',exact:true}).click();
  await page.getByRole('img',{name:'Best recorded yield by query count'}).waitFor();assert.equal(saved[0].result.replay.summary.length,4);
  const download=page.waitForEvent('download');await page.getByRole('link',{name:'Download replay-curves.svg',exact:true}).click();assert.match(await readFile(await(await download).path(),'utf8'),/Arial/);
  assert.doesNotMatch(await page.locator('.bo-panel').innerText(),/[\u4e00-\u9fff]/);
  await mkdir('runtime/evaluations/bayesian-optimization',{recursive:true});await page.screenshot({path:'runtime/evaluations/bayesian-optimization/replay-ui.png',fullPage:true});
  await page.getByRole('button',{name:'Next experiment',exact:true}).click();
  await page.getByRole('button',{name:'Add candidate',exact:true}).click();await page.getByLabel('Solvent 1',{exact:true}).fill('DCE');await page.getByLabel('Ligand / acid 1',{exact:true}).fill('L1');
  await page.getByRole('button',{name:'Suggest next experiments',exact:true}).click();await page.getByText('No unmeasured candidate remains in the supplied pool. Add genuinely untested conditions to continue.',{exact:true}).waitFor();
  await page.getByLabel('Solvent 1',{exact:true}).fill('Novel solvent');await page.getByRole('button',{name:'Suggest next experiments',exact:true}).click();
  await page.getByText('Record measured outcomes and continue',{exact:true}).click();
  await page.getByLabel('Laboratory experiment ID',{exact:true}).fill('TEST-NEW-1');await page.getByLabel('Measured yield (%)',{exact:true}).fill('0');await page.getByRole('checkbox').check();
  await page.getByRole('button',{name:'Save measurements',exact:true}).click();await page.getByText('Saved 1 measurements in a new dataset.',{exact:true}).waitFor();
  assert.equal(feedback,1);assert.equal(dataset.data.at(-1).yieldPercent,0);assert.equal(datasets[0].data.length,8);assert.equal(dataset.data.length,9);
  assert.equal(await page.getByRole('region',{name:'Optimization result'}).count(),0);
  await page.locator('.bo-history').first().click();await page.getByText('Record measured outcomes and continue',{exact:true}).waitFor();const feedbackDetails=page.locator('details').filter({has:page.getByText('Record measured outcomes and continue',{exact:true})});if(await feedbackDetails.getAttribute('open')===null)await page.getByText('Record measured outcomes and continue',{exact:true}).click();assert.equal(await page.getByLabel('Measurement method',{exact:true}).inputValue(),'NMR');
  await page.getByLabel('Experimental dataset',{exact:true}).selectOption('DATA-1');assert.equal(await page.getByRole('region',{name:'Optimization result'}).count(),0);
  await page.getByLabel('Upload experimental workbook',{exact:true}).setInputFiles({name:'fixture.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from('synthetic-upload')});
  await page.getByRole('button',{name:'Import workbook',exact:true}).click();assert.equal(imports,1);
  for(const width of [1440,390]){await page.setViewportSize({width,height:1100});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});
