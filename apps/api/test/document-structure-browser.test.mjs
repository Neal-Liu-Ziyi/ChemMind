import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
test('paper viewer preserves knowledge and PDF links without duplicated raw blocks or parser diagnostics',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
  const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
  try{
    browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1000,height:850}});
    const issues=[{code:'missing-caption',detail:'Missing caption',suggestedAction:'visual-review'}];
    await page.route('**/api/**',route=>route.fulfill({json:route.request().url().endsWith('document-structures')?{enabled:true,documents:[{document_id:'D',id:'E',title:'Catalyst comparison',state:'completed',summary:{blocks:1,tables:1,figures:0},issues}]}:{issues,links:[{status:'resolved',relation:'note_for'}],blocks:[{id:'B',kind:'table',content:{text:'Table 1',assets:[]},locators:[{pageNumber:2}],annotations:[{kind:'table-structure',payload:{num_rows:2,table_cells:[{start_row_offset_idx:0,start_col_offset_idx:0,text:'Yield (%)'},{start_row_offset_idx:1,start_col_offset_idx:0,text:'<1'}]}}]}]}}));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/document-structure.html`);
    await page.getByRole('button',{name:'查看文献内容与来源'}).click();
    await page.route('**/knowledge-cards?documentId=D',route=>route.fulfill({json:{cards:[{documentId:'D',entityIndex:[{name:'benzoic acid'},{name:'ethanol'}],relationships:[{acid:{name:'benzoic acid'},alcohol:{name:'ethanol'},evidence:[{quote:'In this study, esterification of benzoic acid with ethanol was investigated.',pages:[2]}]}]}]}}));
    await page.getByText('知识卡：实体与反应依据',{exact:true}).click();
    await page.getByText('benzoic acid ＋ ethanol',{exact:true}).waitFor();
    assert.match(await page.getByRole('link',{name:'第 2 页',exact:true}).getAttribute('href'),/\/literature\/D\/file#page=2$/);
    assert.equal(await page.getByText('问题与关联',{exact:true}).count(),0);
    assert.equal(await page.getByText('表格 · p.2 · Table 1',{exact:true}).count(),0);
    assert.match(await page.getByRole('link',{name:'打开 PDF',exact:true}).getAttribute('href'),/\/literature\/D\/file$/);
    await page.screenshot({path:'/tmp/auto-r-document-structure.png'});
    await page.setViewportSize({width:390,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  }finally{await browser?.close();await server.close();}
});
test('structured excerpts show measurement basis and unresolved attribution with local source links',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1000,height:850}});
  await page.route('**/api/**',route=>{const url=route.request().url();const data=url.endsWith('document-structures')?{enabled:true,documents:[{document_id:'D',id:'E',title:'Research source',state:'completed',summary:{blocks:2},issues:[]}]}:url.includes('/knowledge-cards?')?{cards:[{documentId:'D',observations:{coverage:{records:2,recordedChunks:2,sourceChunks:5,omittedRecords:0},records:[{id:'O1',categories:['measurement'],origin:'unclear',interpretation:'mixed-predicted-and-reported',measurementKinds:['isolated-yield'],quantities:[{kind:'percentage',raw:'95.4%'}],methods:[],evidence:{quote:'The isolated yield was 95.4%, compared with a predicted value of 98%.',pages:[2]}},{id:'O2',categories:['method'],origin:'cited-work',interpretation:'reported-text',measurementKinds:[],quantities:[],methods:['GC-FID'],evidence:{quote:'Smith et al. used GC-FID.',pages:[3]}}]}}]}:url.endsWith('/chunks')?{sets:[],chunks:[]}:{metadata:{authors:[],affiliations:[]}};return route.fulfill({json:data});});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/document-structure.html`);await page.getByRole('button',{name:'查看文献内容与来源'}).click();await page.getByText('知识卡：实体与反应依据',{exact:true}).click();
  const section=page.getByRole('region',{name:'结构化文献摘录'});await section.getByText('实验归属待核查 · 分离收率 · 第 2 页',{exact:true}).click();await section.getByText('预测值与报告值共现，尚未逐一对应。',{exact:true}).waitFor();assert.match(await section.getByRole('link',{name:'原 PDF 页 2',exact:true}).getAttribute('href'),/file#page=2$/);
  await section.getByRole('combobox').selectOption('method');assert.equal(await section.getByText('实验归属待核查 · 分离收率 · 第 2 页',{exact:true}).count(),0);await section.getByText('引用研究 · GC-FID · 第 3 页',{exact:true}).click();await section.getByText('Smith et al. used GC-FID.',{exact:true}).waitFor();
  await page.setViewportSize({width:390,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));await page.screenshot({path:'/tmp/auto-r-semantic-card.png'});
 }finally{await browser?.close();await server.close();}
});
