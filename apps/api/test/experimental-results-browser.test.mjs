import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {readFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {syntheticExperiments} from '../../../tests/helpers/synthetic-experiments.mjs';
import {parseMcpDataset} from '../src/services/mcp-dataset.mjs';
import {analyzeExperiments,heatmapSvg,depictExperiment,experimentsCsv,scopeSvg} from '../src/services/experimental-results.mjs';

test('experimental result UI shows a synthetic screen, structures, exclusions and project-bound handoff',
 {skip:process.env.RUN_EXPERIMENT_BROWSER_TESTS!=='1',timeout:90000},async()=>{
 const {filename,base64}=syntheticExperiments();
 const file={name:filename,mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(base64,'base64')};
 const parsed=await parseMcpDataset({filename,base64},{experimental:true});
 const report=analyzeExperiments(parsed.rows),heatmaps=Object.fromEntries(report.comparisons.map(g=>[g.id,heatmapSvg(g)]));
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});let browser;
 try{
  await server.listen();browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});
  const page=await browser.newPage({viewport:{width:1440,height:1100}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  let imports=0;
  await page.route('**/api/mcp/projects/P/**',async route=>{
   const url=new URL(route.request().url());
   if(url.pathname.endsWith('/datasets'))return route.fulfill({json:{datasets:[{id:'DATA-real-fixture',name:filename,rows:parsed.rows.length,provenance:parsed.provenance}]}});
   if(url.pathname.endsWith('/preview'))return route.fulfill({json:{report}});
   if(url.pathname.endsWith('/import')){imports++;return route.fulfill({json:{dataset:{id:'DATA-real-fixture'}}});}
   if(url.pathname.endsWith('/records')){const rows=parsed.rows.filter(r=>r.plate===url.searchParams.get('plate')),start=Number(url.searchParams.get('page'))*12;return route.fulfill({json:{total:rows.length,records:await Promise.all(rows.slice(start,start+12).map(depictExperiment))}});}
   if(url.pathname.endsWith('/export')){const format=url.searchParams.get('format'),rows=parsed.rows.filter(r=>r.plate===url.searchParams.get('plate'));return route.fulfill({headers:{'Content-Disposition':`attachment; filename="test.${format==='csv'?'csv':'svg'}"`},contentType:format==='csv'?'text/csv':'image/svg+xml',body:format==='csv'?experimentsCsv(rows):format==='scope'?await scopeSvg(rows):heatmaps[url.searchParams.get('group')]});}
   return route.fulfill({json:{report,heatmaps}});
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/experimental-results.html`);
  await page.getByRole('img',{name:'PL91 条件与产率热图'}).waitFor();
  assert.match(await page.locator('.experimental-metrics').innerText(),/29/);
  await page.getByText('查看固定底物与全部条件',{exact:true}).click();
  assert.equal(await page.getByRole('region',{name:'实验条件比较'}).locator('tbody tr').count(),24);
  assert.match(await page.getByRole('link',{name:'带入研究对话'}).getAttribute('href'),/projectId=P&experimentDataset=DATA-real-fixture/);
  const download=page.waitForEvent('download');await page.getByRole('link',{name:'下载可编辑 SVG'}).click();const svg=await readFile(await(await download).path(),'utf8');assert.match(svg,/23%/);assert.match(svg,/>0%/);
  await page.getByRole('button',{name:'待核对记录',exact:true}).click();assert.equal(await page.getByRole('region',{name:'待核对记录'}).locator('tbody tr').count(),1);assert.match(await page.getByRole('region',{name:'待核对记录'}).innerText(),/review/);
  await page.getByRole('button',{name:'结构与产率',exact:true}).click();await page.locator('.experimental-cards article').first().waitFor();assert.equal(await page.locator('.experimental-cards article').count(),12);
  await page.getByRole('button',{name:'下一页'}).click();await page.getByText('2 / 3',{exact:true}).waitFor();
  await page.getByLabel('实验批次').selectOption('PL92');await page.locator('figcaption').getByText('原表产物结构（待确认）',{exact:true}).first().waitFor();assert.equal(await page.locator('.experimental-cards article').count(),4);
  await page.getByLabel('上传最终实验汇总').setInputFiles(file);await page.getByRole('button',{name:'确认导入并分析'}).waitFor();await page.getByRole('button',{name:'确认导入并分析'}).click();await page.getByText(/已保存至当前项目/).waitFor();assert.equal(imports,1);
  await page.getByRole('button',{name:'条件比较',exact:true}).click();
  await mkdir('output/experimental-results',{recursive:true});await page.screenshot({path:'output/experimental-results/conditions-browser.png',fullPage:true});
  for(const width of [1440,390]){await page.setViewportSize({width,height:1100});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});
