import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {buildSemanticObservations} from '../src/services/literature-semantic-policy.mjs';
test('operation wording keeps stirring distinct from magnetic separation and does not claim execution',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}});
  const text='The sample was magnetically stirred. It was filtered and washed. Magnetic separation was not performed.',observations=buildSemanticObservations({documentId:'D',extractionId:'E',setId:'S',excerpts:[{chunkId:'C',kind:'paragraph',text,pages:[3]}]});
  await page.route('**/api/**',route=>route.fulfill({json:route.request().url().endsWith('document-structures')?{enabled:true,documents:[{document_id:'D',id:'E',title:'Operation source',state:'completed',summary:{blocks:1},issues:[]}]}:route.request().url().includes('/knowledge-cards?')?{cards:[{documentId:'D',observations}]}:{metadata:{authors:[],affiliations:[]},sets:[],chunks:[]}}));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/document-structure.html`);await page.getByRole('button',{name:'查看文献内容与来源'}).click();await page.getByText('知识卡：实体与反应依据',{exact:true}).click();
  const section=page.getByRole('region',{name:'结构化文献摘录'});await section.getByRole('combobox').selectOption('operation');for(const summary of await section.locator('summary').all())await summary.click();
  assert.match(await section.innerText(),/磁力搅拌/);assert.match(await section.innerText(),/磁性分离/);assert.match(await section.innerText(),/是否实际执行及作用对象仍待核查/);assert.match(await section.innerText(),/Magnetic separation was not performed/);assert.equal(observations.experiments.length,0);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 }finally{await browser?.close();await server.close();}
});
test('chemical role excerpts show source assertions and analytical context without inferred reaction identities',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}});
  const observations=buildSemanticObservations({documentId:'D',extractionId:'E',setId:'S',excerpts:[{chunkId:'C',kind:'paragraph',text:'Deuterated methanol was employed as the solvent for NMR spectroscopy.',pages:[3]}]});
  await page.route('**/api/**',route=>route.fulfill({json:route.request().url().endsWith('document-structures')?{enabled:true,documents:[{document_id:'D',id:'E',title:'Role source',state:'completed',summary:{blocks:1},issues:[]}]}:route.request().url().includes('/knowledge-cards?')?{cards:[{documentId:'D',observations}]}:{metadata:{authors:[],affiliations:[]},sets:[],chunks:[]}}));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/document-structure.html`);await page.getByRole('button',{name:'查看文献内容与来源'}).click();await page.getByText('知识卡：实体与反应依据',{exact:true}).click();
  const section=page.getByRole('region',{name:'结构化文献摘录'});await section.getByRole('combobox').selectOption('chemical-role');await section.locator('summary').click();
  await section.getByText('原文明确表述的用途；主体身份和具体实验对应仍待核查。',{exact:true}).waitFor();assert.match(await section.innerText(),/Deuterated methanol — 溶剂 · 分析测量语境/);
  assert.match(await section.getByRole('link',{name:'原 PDF 页 3',exact:true}).getAttribute('href'),/file#page=3$/);assert.equal(observations.experiments.length,0);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }finally{await browser?.close();await server.close();}
});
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
test('entry footnotes display column and row scope with original note page links',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage();
  const entry={id:'LEX',binding:'same-table-row',origin:'cited-work',status:'active',reviewStatus:'unreviewed',fields:[{id:'V',role:'isolated-yield',raw:'92',header:'Yield b (%)'}],evidence:{setId:'S',quote:'Original table text.',pages:[2]},qualifiers:[],footnoteLinks:[{marker:'b',scope:'column',note:{quote:'b Isolated yield based on benzoic acid.',pages:[2]},reuse:false},{marker:'d',scope:'row',note:{quote:'d Reuse of the catalyst.',pages:[2]},reuse:true}]};
  entry.footnoteLinks.push({marker:'3',scope:'row',markerEvidence:{basis:'native-superscript',anchorText:'8'},note:{quote:'3 Freshly dried methanol was used.',pages:[3]},reuse:false});entry.evidenceUnits=[entry.evidence,{quote:'3 Freshly dried methanol was used.',pages:[3]}];
  await page.route('**/api/**',route=>{const url=route.request().url();return route.fulfill({json:url.endsWith('document-structures')?{enabled:true,documents:[{document_id:'D',id:'E',title:'Footnote fixture',state:'completed',summary:{blocks:1},issues:[]}]}:url.includes('/knowledge-cards?')?{cards:[{documentId:'D',observations:{records:[],experiments:[entry],coverage:{records:0,sourceChunks:1,recordedChunks:0,omittedRecords:0}}}]}:url.endsWith('/chunks')?{sets:[],chunks:[]}:{metadata:{authors:[],affiliations:[]}}});});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/document-structure.html`);await page.getByRole('button',{name:'查看文献内容与来源'}).click();await page.getByText('知识卡：实体与反应依据',{exact:true}).click();const entries=page.getByRole('region',{name:'文献实验条目'});await entries.locator('summary').filter({hasText:'条目 1'}).click();await entries.getByText('本条目适用的来源脚注',{exact:true}).click();assert.match(await entries.innerText(),/b · 该列/);assert.match(await entries.innerText(),/d · 该行/);assert.match(await entries.innerText(),/不按新鲜催化剂处理/);assert.equal(await entries.getByRole('link',{name:'脚注原 PDF 页 2',exact:true}).count(),2);
  assert.match(await entries.innerText(),/行号 8 旁的上标 3/);assert.match(await entries.getByRole('link',{name:'脚注原 PDF 页 3',exact:true}).getAttribute('href'),/file#page=3$/);await entries.getByText('支持原文',{exact:true}).click();assert.match(await entries.innerText(),/Original table text/);assert.match(await entries.innerText(),/Freshly dried methanol/);
  await page.setViewportSize({width:390,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));await page.screenshot({path:'/tmp/auto-r-footnote-scope.png'});
 }finally{await browser?.close();await server.close();}
});
test('compound references show definitions and unresolved labels, while continuation entries show both source sentences',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1000,height:900}});
  const first={setId:'S',quote:'In this study, esterification was performed at 80 °C.',pages:[2]},second={quote:'Under these conditions, the yield was 95%.',pages:[2]};
  const compoundReferences={definitions:[{id:'CMP',label:'1',entityId:'benzoic-acid',name:'benzoic acid',evidence:{quote:'benzoic acid (1)',pages:[1]}}],references:[{id:'REF',label:'1',status:'source-linked-unreviewed',name:'benzoic acid',definitionIds:['CMP'],evidence:{quote:'1 has been refluxed',pages:[2]}},{id:'UNK',label:'3',status:'undefined',definitionIds:[],evidence:{quote:'compound 3',pages:[3]}}],unresolved:1};
  await page.route('**/api/**',route=>{const url=route.request().url();return route.fulfill({json:url.endsWith('document-structures')?{enabled:true,documents:[{document_id:'D',id:'E',title:'Reference fixture',state:'completed',summary:{blocks:1},issues:[]}]}:url.includes('/knowledge-cards?')?{cards:[{documentId:'D',observations:{records:[],coverage:{records:0,sourceChunks:1,recordedChunks:0,omittedRecords:0},compoundReferences,experiments:[{id:'LEX',binding:'explicit-continuation',origin:'this-study',status:'active',reviewStatus:'unreviewed',fields:[],qualifiers:[],evidence:first,evidenceUnits:[first,second]}]}}]}:url.endsWith('/chunks')?{sets:[],chunks:[]}:{metadata:{authors:[],affiliations:[]}}});});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/document-structure.html`);await page.getByRole('button',{name:'查看文献内容与来源'}).click();await page.getByText('知识卡：实体与反应依据',{exact:true}).click();
  const entries=page.getByRole('region',{name:'文献实验条目'});await entries.locator('summary').filter({hasText:'明确跨句指代'}).click();await entries.getByText('支持原文',{exact:true}).click();assert.match(await entries.innerText(),/performed at 80 °C/);assert.match(await entries.innerText(),/yield was 95%/);
  const refs=page.getByRole('region',{name:'化合物编号引用'});await refs.getByText('编号 1 · benzoic acid · 已关联原文，待核验',{exact:true}).click();await refs.getByText('名称定义来源：benzoic acid (1)',{exact:true}).waitFor();assert.match(await refs.getByRole('link',{name:'原 PDF 页 2',exact:true}).getAttribute('href'),/file#page=2$/);await refs.getByText('编号 3 · 未找到明确名称定义',{exact:true}).click();await refs.getByText('compound 3',{exact:true}).waitFor();
  await page.setViewportSize({width:390,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));await page.screenshot({path:'/tmp/auto-r-compound-references.png'});
 }finally{await browser?.close();await server.close();}
});
test('researcher corrects, retracts and restores a source-bound entry without editing the original value',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1000,height:900}}),requests=[];
  let entry={id:'LEX1',binding:'same-table-row',origin:'unclear',status:'active',sourceFingerprint:'HASH',reviewVersion:0,reviewStatus:'unreviewed',fields:[{id:'cell1',role:'yield-unspecified',raw:'95',header:'Yield (%)'}],evidence:{setId:'SET',quote:'Table original value: 95',pages:[2]},qualifiers:[],reviewHistory:[]};
  await page.route('**/api/**',async route=>{const url=route.request().url();let data;
   if(url.endsWith('/experiment-review')){const input=route.request().postDataJSON();requests.push(input);assert.equal(input.expectedVersion,entry.reviewVersion);assert.equal(input.sourceFingerprint,'HASH');entry={...entry,reviewVersion:entry.reviewVersion+1,reviewStatus:'researcher-adjusted',reviewHistory:[...entry.reviewHistory,{version:entry.reviewVersion+1,action:input.action,reason:input.reason}]};if(input.action==='correct')entry={...entry,origin:input.origin,fields:entry.fields.map(f=>({...f,role:input.fieldRoles.find(r=>r.id===f.id).role}))};else entry.status=input.action==='retract'?'retracted':'active';data={version:entry.reviewVersion};}
   else if(url.endsWith('document-structures'))data={enabled:true,documents:[{document_id:'D',id:'E',title:'Source table',state:'completed',summary:{blocks:1},issues:[]}]};
   else if(url.includes('/knowledge-cards?'))data={cards:[{documentId:'D',observations:{records:[],experiments:[entry],coverage:{records:0,recordedChunks:0,sourceChunks:1,omittedRecords:0}},reviewSummary:{staleReviews:0}}]};
   else data=url.endsWith('/chunks')?{sets:[],chunks:[]}:{metadata:{authors:[],affiliations:[]}};
   await route.fulfill({json:data});
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/document-structure.html`);await page.getByRole('button',{name:'查看文献内容与来源'}).click();await page.getByText('知识卡：实体与反应依据',{exact:true}).click();const section=page.getByRole('region',{name:'文献实验条目'});
  await section.locator('summary').filter({hasText:'条目 1'}).click();await section.getByRole('button',{name:'纠正／撤回',exact:true}).click();assert.equal(await section.getByRole('button',{name:'保存纠正',exact:true}).isEnabled(),false);
  await section.getByLabel('分类 1',{exact:true}).selectOption('isolated-yield');await section.getByRole('textbox').fill('Checked the isolated-yield footnote.');await section.getByRole('button',{name:'保存纠正',exact:true}).click();await section.getByText('分离收率：95（Yield (%)）',{exact:true}).waitFor();
  await section.getByRole('button',{name:'纠正／撤回',exact:true}).click();await section.getByRole('textbox').fill('Temporarily withhold this entry.');await section.getByRole('button',{name:'撤回条目',exact:true}).click();await section.getByText('尚无来源关联足够明确的条目。',{exact:true}).waitFor();await section.getByLabel('显示已撤回条目').check();await section.locator('summary').filter({hasText:'条目 1'}).click();await section.getByRole('button',{name:'恢复…',exact:true}).click();await section.getByRole('textbox').fill('Original source checked again.');await section.getByRole('button',{name:'恢复条目',exact:true}).click();await section.getByRole('button',{name:'纠正／撤回',exact:true}).waitFor();assert.deepEqual(requests.map(r=>r.action),['correct','retract','restore']);assert.ok(requests.every(r=>!('raw' in r)));assert.equal(entry.fields[0].raw,'95');
  await page.setViewportSize({width:390,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));await page.screenshot({path:'/tmp/auto-r-literature-review.png'});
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
