import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
test('unified paper list supports multiselect, batch queueing, metadata and real phase progress',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1100,height:900}});const requests=[];
    const rows=[{document_id:'D1',title:'First catalyst paper',doi:'10.1234/first',original_filename:'first.pdf',page_count:6,extracted_page_count:6,state:null,device_runtime:{selectedDevice:'cpu',fallbackReason:'gpu-operation-unsupported'}},{document_id:'D2',title:'Second catalyst paper',original_filename:'second.pdf',page_count:4,state:null},{document_id:'D3',id:'E3',title:'Completed paper',state:'completed',summary:{blocks:10,tables:1,figures:1},issues:[],chunk_set_id:'C3',chunk_summary:{chunks:4}}];
  await page.route('**/api/**',async route=>{if(route.request().method()==='POST'){
    const {documentIds}=route.request().postDataJSON();
    if(route.request().url().endsWith('/cancel')){const stopped=rows.filter(row=>['running','queued'].includes(row.state)&&(!documentIds||documentIds.includes(row.document_id)));for(const row of stopped)row.state='cancelled';return route.fulfill({json:{cancelled:stopped.map(row=>({id:row.id,document_id:row.document_id}))}});}
    requests.push(documentIds);for(const id of documentIds){const row=rows.find(r=>r.document_id===id);Object.assign(row,{state:'running',started_at:new Date(Date.now()-65000).toISOString(),progress_phase:'extracting-regions',completed_pages:2,total_pages:6});}return route.fulfill({json:{results:documentIds.map(documentId=>({documentId,id:'E'+documentId,state:'queued'}))}});}return route.fulfill({json:{enabled:true,documents:rows}});});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/document-structure.html`);
  await page.getByRole('checkbox',{name:'选择文献 First catalyst paper',exact:true}).check();
  await page.getByRole('button',{name:'解析所选（1）',exact:true}).click();
  assert.deepEqual(requests[0],['D1']);await page.getByText('正在保存原图表区域 · 2/6 页',{exact:true}).waitFor();
  await page.getByText('运行设备：CPU · GPU 模型或算子不兼容，已回退 CPU',{exact:true}).waitFor();
  assert.equal(await page.getByRole('progressbar',{name:'图表区域提取进度 First catalyst paper'}).getAttribute('value'),'2');
  await page.getByRole('button',{name:'一键解析未处理文献',exact:true}).click();assert.deepEqual(requests[1],['D2']);
  assert.equal(await page.getByRole('checkbox',{name:'选择文献 Completed paper',exact:true}).isDisabled(),true);
  assert.equal(await page.getByRole('link',{name:'打开 PDF',exact:true}).count(),3);
  const first=page.locator('article').filter({hasText:'First catalyst paper'});
  await first.getByRole('button',{name:'终止此篇',exact:true}).click();
  await first.getByText('已终止。原 PDF 与已完成结果已保留。',{exact:true}).waitFor();
  await page.getByRole('button',{name:'一键终止待处理任务（1）',exact:true}).click();
  await page.getByText('已终止：2',{exact:true}).waitFor();
  assert.equal(await page.locator('article').filter({hasText:'Completed paper'}).getByText('已切片 · 4 个',{exact:true}).count(),1);
  await first.getByRole('button',{name:'重试解析',exact:true}).click();
  await first.getByRole('button',{name:'终止此篇',exact:true}).waitFor();
  await page.screenshot({path:'/tmp/auto-r-structure-batch.png'});
  await page.setViewportSize({width:390,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 }finally{await browser?.close();await server.close();}
});
