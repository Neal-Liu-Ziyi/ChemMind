import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {harness} from './fixtures/research-scheme-fixtures.mjs';
import {executeResearchScheme} from '../src/services/research-scheme-service.mjs';
import {schemeReport,schemeReportHtml} from '../src/services/research-scheme-report.mjs';

test('scheme card shows hypotheses, products, provenance, controls, export and resumable revisions on desktop/mobile',
 {skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:60000},async()=>{
 const h=harness(),result=await executeResearchScheme(h.task,h.deps);
 let run={...h.task,result,status:'completed',stage:'complete',scopeCurrent:true,sourceWarnings:[],history:[{id:h.task.id,version:1,status:'completed'}],budget:{calls:6,tokens:1200,maxCalls:16,maxTokens:160000}};
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});let browser;
 try{
  await server.listen();browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});
  const page=await browser.newPage(),errors=[],writes=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/projects/P/research-schemes/**',route=>{
   const path=new URL(route.request().url()).pathname;
   if(path.endsWith('/report'))return route.fulfill({json:{markdown:schemeReport(run),html:schemeReportHtml(run)}});
   if(route.request().method()==='POST'){
    const body=route.request().postDataJSON();writes.push({path,body});
    if(path.endsWith('/control'))run={...run,status:body.action==='pause'?'paused':'queued'};
    else if(path.endsWith('/revise'))run={...run,id:'SCHEME-2',version:2,status:'queued',stage:'waiting-substrates',result:{},request:{...run.request,screeningCount:body.screeningCount},history:[{id:'SCHEME-2',version:2,status:'queued'},...run.history]};
   }
   return route.fulfill({json:run});
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-scheme.html`);
  await page.getByText('研究方案与简报 · v1',{exact:true}).waitFor();
  const overview=page.getByRole('region',{name:'实验条件总览'});
  assert.equal(await overview.isVisible(),true);
  assert.equal(await overview.getByText(/60 °C/).count(),7,'Numerical conditions must be visible before opening provenance details');
  assert.equal(await page.getByRole('img',{name:'预测产物：乙酸乙酯候选'}).count(),1);
  await page.getByText('参数与来源',{exact:true}).first().click();
  await page.getByText('机理对照（独立于初筛） · 1',{exact:true}).click();
  await page.getByText('事实与有边界的经验',{exact:true}).click();
  assert.ok(await page.getByText('文献报道',{exact:true}).count()>0);assert.ok(await page.getByText('未知',{exact:true}).count()>0);
  assert.equal(await page.getByText('前者支持催化贡献，后者仍需排除灵敏度不足',{exact:false}).count(),1);
  for(const width of [1440,768,390]){await page.setViewportSize({width,height:1000});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`overflow at ${width}`);}
  await page.setViewportSize({width:1440,height:1100});await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:'/tmp/autoresearch-scheme-card.png'});
  const downloaded=page.waitForEvent('download');await page.getByRole('button',{name:'导出图文简报',exact:true}).click();
  const file=await downloaded,html=await readFile(await file.path(),'utf8');assert.match(html,/<table>/);assert.match(html,/data:image\/svg\+xml/);assert.ok(!html.includes('<script'));
  const preview=await browser.newPage({viewport:{width:1280,height:1100}});await preview.setContent(html);assert.equal(await preview.locator('h1').count(),1);assert.equal(await preview.locator('table').count(),7);await preview.screenshot({path:'/tmp/autoresearch-scheme-report.png'});await preview.locator('table').first().scrollIntoViewIfNeeded();await preview.screenshot({path:'/tmp/autoresearch-scheme-conditions.png'});await preview.close();
  await page.getByRole('button',{name:'调整方案',exact:true}).click();await page.getByLabel('希望调整什么？').fill('只比较前三组条件');await page.getByLabel('初筛组数上限（1–24）').fill('3');
  await page.getByRole('button',{name:'保存修订并生成',exact:true}).click();await page.getByText('研究方案与简报 · v2',{exact:true}).waitFor();
  assert.equal(writes.at(-1).body.expectedVersion,1);assert.equal(writes.at(-1).body.screeningCount,3);
  await page.getByRole('button',{name:'暂停方案',exact:true}).click();await page.getByRole('button',{name:'继续方案',exact:true}).waitFor();
  await page.getByRole('button',{name:'继续方案',exact:true}).click();await page.getByRole('button',{name:'暂停方案',exact:true}).waitFor();
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});
