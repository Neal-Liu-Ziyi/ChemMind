import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
test('quality UI separates negative and unjudged candidates from relation confirmation errors',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}});
  await page.addInitScript(()=>sessionStorage.setItem('quality-current',JSON.stringify({id:'negative-check',input_hash:'test-corpus',created_at:'2026-09-14T00:00:00Z',report:{status:'needs-attention',documentCount:26,readyDocuments:26,pendingDocuments:[],examinedExcerpts:100,issues:[],regressions:[{id:'negative',label:'磁性回收反例',status:'needs-attention',negativeCandidates:1,unjudged:4,relationMetrics:{judged:2,knownConfirmedRecall:null,relationFalse:0}}],externalModelCalls:0,overallRetrievalAccuracy:null,chemicalAccuracy:null}})));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/paper-quality.html`);await page.locator('summary').filter({hasText:'已知开发回归用例'}).click();
  const item=page.getByRole('listitem').filter({hasText:'磁性回收反例'});await item.waitFor();assert.match(await item.innerText(),/反例候选 1/);assert.match(await item.innerText(),/未判定候选 4/);assert.match(await item.innerText(),/关系误确认 0/);await page.getByText('反例候选是检索命中的候选，不等同于最终回答误确认。',{exact:true}).waitFor();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 }finally{await browser?.close();await server.close();}
});
test('runtime stages show recovery, unknown usage and live task changes without claiming zero usage',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}});
  await page.addInitScript(()=>{if(!sessionStorage.getItem('runtime-stages'))sessionStorage.setItem('runtime-stages',JSON.stringify({scope:'Saved checkpoints only',stages:{knowledgeCards:{status:'completed',total:1,ready:1,timingComplete:false,updatedAt:null},currentReading:{status:'recovering',activeTasks:2,sourceUnits:null,tokens:null,channels:['keyword'],tasks:[{id:'A',kind:'source-action',state:'recovering',phase:'reading',attempt:1,startedAt:'2026-09-13T00:00:00Z',updatedAt:'2026-09-13T00:00:02Z'},{id:'B',kind:'paper-chat',state:'queued',phase:'understanding',attempt:0,startedAt:null,updatedAt:'2026-09-13T00:00:03Z'}]}}}));});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/paper-quality.html`);const stages=page.getByRole('region',{name:'运行阶段',exact:true});await stages.waitFor();
  assert.match(await stages.innerText(),/本轮阅读：等待恢复/);assert.match(await stages.innerText(),/已保留片段 未记录/);assert.match(await stages.innerText(),/来源文字 token 未记录/);assert.match(await stages.innerText(),/部分历史更新时间未记录/);
  await stages.getByText('阅读任务状态',{exact:true}).click();assert.match(await stages.innerText(),/本地来源阅读 · 等待恢复/);assert.match(await stages.innerText(),/任务开始：未记录/);
  await page.evaluate(()=>{const r=JSON.parse(sessionStorage.getItem('runtime-stages'));r.stages.currentReading={status:'not-running',activeTasks:0,sourceUnits:0,tokens:0,tasks:[]};sessionStorage.setItem('runtime-stages',JSON.stringify(r));});
  await page.reload();await page.getByRole('region',{name:'运行阶段',exact:true}).waitFor();assert.match(await stages.innerText(),/本轮阅读：未运行/);assert.equal(await stages.getByText('阅读任务状态',{exact:true}).count(),0);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }finally{await browser?.close();await server.close();}
});
test('evaluations default to automatic checks without annotation forms and reuse saved results',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1200,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/paper-quality.html`);
 await page.getByRole('heading',{name:'检查完成',exact:true}).waitFor();await page.getByRole('heading',{name:'语义检索索引',exact:true}).waitFor();await page.getByRole('heading',{name:'运行阶段与额度含义',exact:true}).waitFor();assert.match(await page.locator('body').innerText(),/1568 \/ 1568/);assert.match(await page.locator('body').innerText(),/导入：已完成 · 26\/26/);assert.match(await page.locator('body').innerText(),/本轮阅读：未运行/);assert.equal(await page.locator('textarea,input').count(),0);assert.match(await page.locator('body').innerText(),/全库检索准确率：未验证/);assert.equal(await page.evaluate(()=>sessionStorage.getItem('quality-posts')),'1');
 await page.reload();await page.getByRole('heading',{name:'检查完成',exact:true}).waitFor();assert.equal(await page.evaluate(()=>sessionStorage.getItem('quality-posts')),'1');
 await page.setViewportSize({width:390,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);await page.screenshot({path:'/tmp/auto-r-paper-quality.png',fullPage:true});
 }finally{await browser?.close();await server.close();}
});
test('image recognition quality separates parseability from exact identity and shows the evaluation boundary',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}});await page.addInitScript(()=>sessionStorage.setItem('molecular-quality',JSON.stringify({available:true,currentBackend:false,sourceKind:'synthetic',total:48,parseable:44,exact:40,connectivityExact:40,stereoCases:21,stereoExact:16,stereoOnlyErrors:0,families:[{family:'isotope',cases:3,exact:0}]})));await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/paper-quality.html`);await page.getByRole('heading',{name:'分子图像识别开发评测',exact:true}).waitFor();await page.getByText('推理代码已有变化；以下为历史评测。',{exact:true}).waitFor();assert.match(await page.getByRole('row').filter({hasText:'输出可解析'}).innerText(),/44\/48/);assert.match(await page.getByRole('row').filter({hasText:'完整分子身份'}).innerText(),/40\/48/);await page.getByText('独立真实文献验收仍待完成。',{exact:true}).waitFor();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'/tmp/auto-r-molecular-quality.png',fullPage:true});
 }finally{await browser?.close();await server.close();}
});
test('public molecular benchmark results keep strict labels, normalized comparison and consistency acceptance separate',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}});
  await page.addInitScript(()=>sessionStorage.setItem('molecular-quality',JSON.stringify({available:true,currentBackend:true,sourceKind:'public-benchmark',trainingOverlap:'unknown',benchmark:{name:'UOB OCSR Benchmark',sourceUri:'https://huggingface.co/datasets/hheiden/UOB_OCSR_benchmark',totalRows:5740,eligibleUnique:4211},total:64,parseable:64,exact:55,connectivityExact:60,standardInchiExact:59,stereoCases:7,stereoExact:2,stereoOnlyErrors:5,stereoTypes:{tetrahedral:0,doubleBond:7},orientationGate:{accepted:58,exactAccepted:53,incorrectAccepted:5,notAccepted:6,correctNotAccepted:2},families:[]})));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/paper-quality.html`);
  await page.getByText('公开基准样本 · 64 例',{exact:true}).waitFor();
  assert.match(await page.getByRole('row').filter({hasText:'完整分子身份'}).innerText(),/55\/64/);assert.match(await page.getByRole('row').filter({hasText:'标准 InChI'}).innerText(),/59\/64/);assert.match(await page.getByRole('row').filter({hasText:'接受结果中与标签一致'}).innerText(),/53\/58/);
  await page.getByText('5 个通过一致性筛查的输出仍与标签不符，需逐图核对。',{exact:true}).waitFor();await page.getByText('标签由目录标识符转换，并非逐图人工标注。',{exact:true}).waitFor();await page.getByText('立体标签类型：四面体 0 · 双键 7',{exact:true}).waitFor();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:'/tmp/auto-r-public-molecular-quality.png',fullPage:true});
 }finally{await browser?.close();await server.close();}
});
