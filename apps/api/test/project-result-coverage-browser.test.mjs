import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
test('chat shows scoped result coverage, missing identities and ambiguous groups at mobile width',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});
  for(const kind of ['complete','missing','ambiguous','reference','changed','unresolved','withheld']){
   const page=await browser.newPage({viewport:{width:390,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const coverage={available:20,included:kind==='missing'?0:6,matched:kind==='missing'?0:kind==='ambiguous'?12:6,omittedMatching:kind==='ambiguous'?6:0,selection:'Fixture scope',scope:{kind:'explicit-identities',references:[{type:'group',value:kind==='missing'?'R99':'R1',excluded:false}],globalReplicates:[],missingReferences:kind==='missing'?[{type:'group',value:'R99'}]:[],ambiguousGroups:kind==='ambiguous'?[{group:'R1',approvalVersions:2}]:[]}};
   if(['reference','changed','unresolved','withheld'].includes(kind)){
    coverage.included=['unresolved','withheld'].includes(kind)?0:1;coverage.matched=kind==='unresolved'?0:1;coverage.scope.references=[];
    coverage.previousReferences={active:true,references:kind==='unresolved'?[]:[{citationId:'S2',title:'Sample fixture',referencedVersion:1,currentVersion:kind==='changed'?2:1,changed:kind==='changed',included:kind!=='withheld',excluded:false,currentCitationId:kind==='withheld'?null:'S1'}],unresolved:kind==='unresolved'?[{reason:'previous-result-not-unique',count:2}]:[]};
   }
   await page.addInitScript(c=>sessionStorage.setItem('result-coverage-fixture',JSON.stringify(c)),coverage);await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html`);
   if(kind!=='unresolved')await page.getByText(`在本轮请求范围内匹配到 ${coverage.matched} 条当前结果，向分析提供 ${coverage.included} 条。`,{exact:true}).waitFor();
   else{await page.getByText('先前结果的指代不明确或不可用，请明确引用编号、实验或样品身份。',{exact:true}).waitFor();assert.equal(await page.getByText(/匹配到 0 条当前结果/).count(),0);}
   if(kind==='missing')await page.getByText('没有匹配的当前结果：R99',{exact:true}).waitFor();
   if(kind==='ambiguous'){await page.getByText(/R1 出现在 2 个批准批次中/).waitFor();await page.getByText(/部分匹配结果因上下文限制/).waitFor();}
   if(kind==='complete')assert.equal(await page.getByText(/部分匹配结果因上下文限制/).count(),0,'Results outside the requested group are not reported as missing');
   if(kind==='reference')await page.getByText(/已按先前引用 S2 找到对应结果。 本轮引用编号：S1。/).waitFor();
   if(kind==='changed')await page.getByText(/先前 S2 引用版本 1；本轮读取当前版本 2。/).waitFor();
   if(kind==='withheld'){await page.getByText(/本轮未提供其测量内容/).waitFor();assert.equal(await page.getByText(/本轮读取当前版本/).count(),0);}
   assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));if(kind==='missing')await page.screenshot({path:'/tmp/auto-r-result-coverage.png'});if(kind==='changed')await page.screenshot({path:'/tmp/auto-r-previous-result-reference.png'});await page.close();
  }
 }finally{await browser?.close();await server.close();}
});
