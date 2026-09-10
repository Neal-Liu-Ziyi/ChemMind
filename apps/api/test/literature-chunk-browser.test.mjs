import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
test('chunk preview prepares missing chunks and displays source selection, context and page links',{skip:process.env.RUN_CHUNK_BROWSER_TESTS!=='1',timeout:45000},async()=>{
  const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
  try{
    browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1000,height:850}});let prepared=false;
    const member={representationId:'T',blockId:'B',annotationId:null,cellId:null,startUtf16:7,endUtf16:21,exactText:'Isolated yield',locators:[{pageNumber:2,bbox:[0,0,1,1]}]};
    await page.route('**/api/**',route=>{const req=route.request();if(req.method()==='POST')prepared=true;return route.fulfill({json:req.url().endsWith('/sources/T')?{text_content:'Before Isolated yield after.',provenance:{origin:'parser-text'}}:prepared?{sets:[{id:'S',profile:{targetTokens:500,maxTokens:800,tokenizer:'cl100k_base'},summary:{chunks:1,eligible:1,overLimit:0}}],chunks:[{id:'C',ordinal:0,kind:'table',retrieval_text:'Yield (%)\nIsolated yield\n95',token_count:10,eligible:true,members:[member],context_members:[],issues:[],source_objects:{locators:[{pageNumber:2}],assets:[]}}]}:{sets:[],chunks:[]}});});
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/literature-chunks.html`);
    await page.getByRole('button',{name:'生成可追溯切片',exact:true}).click();await page.getByText('1. 表格 · 10 tokens',{exact:true}).click();
    await page.getByRole('button',{name:'来源 1 · p.2',exact:true}).click();await page.locator('mark').waitFor();assert.equal(await page.locator('mark').innerText(),'Isolated yield');
    assert.match(await page.getByRole('link',{name:'原 PDF 页 2',exact:true}).getAttribute('href'),/file#page=2$/);
    await page.screenshot({path:'/tmp/auto-r-chunk-preview.png'});await page.setViewportSize({width:390,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  }finally{await browser?.close();await server.close();}
});

test('figure labels stay with their image and are disclosed separately from retrieval text',{skip:process.env.RUN_CHUNK_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1000,height:850}});
  const labels=['4500','bamboo','350 °C'].map((text,i)=>({representationId:`T${i}`,blockId:`B${i}`,annotationId:null,cellId:null,startUtf16:0,endUtf16:text.length,exactText:text,locators:[{pageNumber:4,bbox:[.1,.1,.2,.2]}]}));
  await page.route('**/api/**',route=>route.request().url().endsWith('chart.png')?route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lZ8AAAAASUVORK5CYII=','base64')}):route.fulfill({json:{sets:[{id:'S',profile:{targetTokens:500,maxTokens:800,tokenizer:'cl100k_base'},summary:{chunks:1,eligible:0,overLimit:0}}],chunks:[{id:'C',ordinal:0,kind:'figure',retrieval_text:'',token_count:0,eligible:false,members:[],context_members:[],issues:['visual-content-not-reviewed'],source_objects:{locators:[{pageNumber:4}],assets:[{filename:'chart.png'}],visualTextMembers:labels}}]}}));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/literature-chunks.html`);
  await page.getByText('1. 图 · 图像与 3 处图内文字 · 暂不用于检索',{exact:true}).click();
  assert.equal(await page.locator('.chunk-retrieval-text').innerText(),'');
  const details=page.locator('.figure-text-labels');assert.equal(await details.getAttribute('open'),null);
  await details.locator('summary').click();assert.match(await details.innerText(),/4500 · bamboo · 350 °C/);
  assert.equal(await page.getByRole('img',{name:'原始来源区域'}).count(),1);
  assert.match(await page.getByRole('link',{name:'原 PDF 页 4',exact:true}).getAttribute('href'),/file#page=4$/);
  await page.screenshot({path:'/tmp/auto-r-figure-labels.png'});
  await page.setViewportSize({width:390,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 }finally{await browser?.close();await server.close();}
});
