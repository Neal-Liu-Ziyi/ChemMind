import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';

test('chat exploration card supports structures, category retry, selection, version editing and narrow screens',
 {skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:60000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});let browser;
 try{
  await server.listen();browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});
  const page=await browser.newPage(),errors=[],writes=[];page.on('pageerror',e=>errors.push(e.message));
  const category={id:'acids',name:'羧酸',english:'carboxylic acids'};
  let run={id:'R',originJobId:'J',version:1,status:'active',contract:{goal:'固定两个组分，探索第三组分',fixedComponents:['烯烃 A','前体 B'],variableComponent:'第三组分',transformation:'加成捕获',componentCount:3,categories:[category],excludedCategories:[],excludedElements:[],constraints:['不使用含硫化合物'],sourceScope:'project',documentIds:['D'],targetPerCategory:5,repairRounds:2,output:'具体分子、结构、原文依据',missingEssentials:[]},budget:{calls:2,tokens:3200,maxCalls:30,maxTokens:200000},tasks:[{id:'T',category,state:'insufficient',round:1,result:{summary:'已有一个候选，证据仍有限。',coverage:{status:'insufficient',uniqueMolecules:1,scaffoldGroups:1,diverseRepresentatives:1,gaps:['需要拓展骨架']},queries:['carboxylic acid capture'],execution:{local:'completed',online:'not-requested'}}}],candidates:[{id:'M',taskId:'T',name:'乙酸',canonicalSmiles:'CC(=O)O',svg:'<svg xmlns="http://www.w3.org/2000/svg" width="280" height="180"><text x="60" y="90" font-size="24">CH₃COOH</text></svg>',identityKey:'m',categoryId:'acids',rationale:'用于探索捕获组分的研究候选，尚未确认适用性。',reactionSites:['羧基氧'],uncertainty:['反应适用性未核实'],disposition:'candidate',exclusionReasons:[],evidence:[{quote:'Acetic acid was considered as a candidate.',relation:'analogous',source:{title:'Test paper',url:'https://example.org/paper',kind:'abstract'},verification:'quote-matched'}],verification:{structure:'parsed',nameStructure:'known-name-match',useEvidence:'quoted-unreviewed',experiment:'not-tested'},scaffold:{label:'无环重原子图分组',key:'g'}}]};
  await page.route('**/api/projects/P/substrate-explorations/**',route=>{
   const path=new URL(route.request().url()).pathname;
   if(route.request().method()==='POST'){
    const body=route.request().postDataJSON();writes.push({path,body});
    if(path.endsWith('/control')){run={...run,status:body.action==='pause'?'paused':'active'};return route.fulfill({json:{id:run.id}});}
    if(path.endsWith('/revise')){run={...run,id:'R2',version:2,contract:body.contract};return route.fulfill({json:run});}
   }
   return route.fulfill({json:run});
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/substrate-exploration.html`);
  await page.getByRole('button',{name:'选中并继续提问'}).waitFor();
  assert.equal(await page.getByRole('img',{name:'乙酸 的二维结构'}).count(),1);
  for(const width of [1440,768,390]){
   await page.setViewportSize({width,height:1000});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`Overflow at ${width}`);
  }
  await page.getByRole('button',{name:'选中并继续提问'}).click();assert.equal(await page.getByLabel('Selected molecule').textContent(),'M: 乙酸');
  await page.getByRole('button',{name:'暂停',exact:true}).click();await page.getByRole('button',{name:'继续',exact:true}).waitFor();
  assert.equal(writes.at(-1).body.expectedVersion,1);
  await page.getByRole('button',{name:'继续',exact:true}).click();await page.getByRole('button',{name:'暂停',exact:true}).waitFor();
  await page.getByRole('button',{name:'补查此类',exact:true}).click();assert.equal(writes.at(-1).body.categoryId,'acids');
  await page.getByRole('button',{name:'调整范围',exact:true}).click();await page.getByLabel('每类候选目标（不凑数）').fill('8');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.getByRole('button',{name:'保存并探索',exact:true}).click();await page.getByText('分类底物探索 · v2',{exact:true}).waitFor();
  assert.equal(writes.at(-1).body.contract.targetPerCategory,8);assert.deepEqual(writes.at(-1).body.contract.fixedComponents,['烯烃 A','前体 B']);
  await page.setViewportSize({width:1440,height:1000});await page.screenshot({path:'/tmp/autoresearch-substrate-card.png',fullPage:true});
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});
