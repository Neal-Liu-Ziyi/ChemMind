import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
test('paper structure cards show literal SMILES separately from chemical images awaiting recognition',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/**',route=>{const url=route.request().url();return route.fulfill({json:url.endsWith('document-structures')?{enabled:true,documents:[{document_id:'D',id:'E',title:'Chemical structure fixture',state:'completed',summary:{blocks:1},issues:[]}]}:url.includes('knowledge-cards')?{cards:[{documentId:'D',extractionId:'E',structureCandidates:{entries:[{id:'LS',rawSmiles:'CCO',canonicalSmiles:'CCO',status:'parsed',source:{quote:'SMILES: CCO',pages:[2]}}],imageRegions:[{id:'I',filename:'asset-1.png',caption:'Scheme 1. Chemical structures.',pages:[3]}],omitted:0}}]}:url.endsWith('/chunks')?{sets:[],chunks:[]}:{blocks:[],links:[],issues:[]}});});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/document-structure.html`);await page.getByRole('button',{name:'查看文献内容与来源',exact:true}).click();await page.getByText('知识卡：实体与反应依据',{exact:true}).click();await page.getByText(/本文结构候选/).click();await page.getByText('SMILES 可解析；来源含义待核查',{exact:true}).waitFor();assert.equal(await page.getByRole('link',{name:'原页 2',exact:true}).getAttribute('href'),'/api/projects/fixture/literature/D/file#page=2');await page.getByText('待识别化学图 · 第 3页',{exact:true}).waitFor();assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'/tmp/auto-r-literature-structures.png'});
 }finally{await browser?.close();await server.close();}
});
