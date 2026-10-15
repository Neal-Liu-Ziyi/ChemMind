import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';

test('reaction dialog fits desktop and narrow screens, localizes and preserves create/revise payloads',
 {skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:60000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});
 let browser;
 try{
  await server.listen();
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});
  const page=await browser.newPage(),errors=[],writes=[];
  page.on('pageerror',e=>errors.push(e.message));
  let state={project:{id:'P',status:'active',mode:'research'},evidence:[{id:'E',title:'Sulfonated carbon aerogel derived from a long literature title '.repeat(4)}],reactions:[]};
  await page.route('**/api/state?projectId=P',route=>route.fulfill({json:state}));
  await page.route('**/api/projects/P/reactions**',route=>{
   const data=route.request().postDataJSON();
   writes.push({method:route.request().method(),data});
   state={...state,reactions:[{...data,id:'R',revisionNumber:writes.length,encodingStatus:'validated',sourceEvidenceTitle:state.evidence[0].title,reactionSmiles:'CCO>>CC=O',components:data.components.map((c,i)=>({...c,id:String(i),structureStatus:'validated',canonicalSmiles:c.smiles}))}]};
   return route.fulfill({json:state});
  });
  const url=`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/reaction-dialog.html`;
  for(const lang of ['zh','en']){
   await page.setViewportSize({width:1440,height:1000});
   await page.goto(url+'?lang='+lang);
   await page.getByRole('button',{name:lang==='zh'?'新建反应':'New Reaction',exact:true}).click();
   const dialog=page.getByRole('dialog');
   await dialog.getByRole('heading',{name:lang==='zh'?'新建反应':'Record Reaction',exact:true}).waitFor();
   assert.equal(await dialog.getByRole('option',{name:lang==='zh'?'反应物':'Reactant',exact:true}).count(),2);
   assert.equal(await dialog.getByRole('option',{name:lang==='zh'?'成功':'Success',exact:true}).count(),1);
   for(const width of [1440,1024,768,390]){
    await page.setViewportSize({width,height:1000});
    const bounds=await dialog.evaluate(el=>{
     const rect=el.getBoundingClientRect();
     return {width:rect.width,left:rect.left,right:rect.right,viewport:innerWidth,overflow:el.scrollWidth-el.clientWidth,
      clipped:[...el.querySelectorAll('input,select,textarea,button')].filter(x=>{const r=x.getBoundingClientRect();return r.width>0&&(r.left<rect.left-1||r.right>rect.right+1)}).map(x=>x.getAttribute('aria-label')||x.textContent)};
    });
    assert.ok(bounds.left>=0&&bounds.right<=bounds.viewport,JSON.stringify(bounds));
    assert.ok(bounds.overflow<=1,JSON.stringify(bounds));
    assert.deepEqual(bounds.clipped,[]);
    if(width===1440)assert.ok(bounds.width>1000);
    if(process.env.REACTION_DIALOG_SCREENSHOTS==='1'&&lang==='zh'&&[1440,390].includes(width))await page.screenshot({path:`/tmp/autoresearch-reaction-${width}.png`});
   }
   if(lang==='en'){await dialog.getByRole('button',{name:'Cancel',exact:true}).click();continue;}
   const save=dialog.getByRole('button',{name:'保存并验证',exact:true});
   assert.equal(await save.isDisabled(),true);
   await dialog.getByLabel('反应名称',{exact:true}).fill('乙醇氧化');
   await dialog.getByLabel('组分 SMILES',{exact:true}).nth(0).fill('CCO');
   await dialog.getByLabel('组分 SMILES',{exact:true}).nth(1).fill('CC=O');
   await dialog.getByLabel('反应结果',{exact:true}).selectOption('success');
   await dialog.getByRole('button',{name:'添加组分',exact:true}).click();
   await dialog.getByLabel('组分名称',{exact:true}).nth(2).fill('催化剂');
   await dialog.getByLabel('组分类型',{exact:true}).nth(2).selectOption('catalyst');
   await dialog.getByLabel('收率（%）',{exact:true}).fill('80');
   await dialog.getByRole('checkbox').check();
   await save.click();await dialog.waitFor({state:'detached'});
   assert.equal(writes[0].method,'POST');
   assert.equal(writes[0].data.outcome,'success');
   assert.equal(writes[0].data.components[2].role,'catalyst');
   assert.equal(writes[0].data.yieldPercent,80);
   await page.getByRole('button',{name:'创建修正版本',exact:true}).click();
   await dialog.getByRole('heading',{name:'修正反应',exact:true}).waitFor();
   await dialog.getByLabel('备注',{exact:true}).fill('修正备注');
   await dialog.getByRole('checkbox').check();
   await dialog.getByRole('button',{name:'保存修正版本',exact:true}).click();
   await dialog.waitFor({state:'detached'});
   assert.equal(writes[1].method,'PATCH');assert.equal(writes[1].data.notes,'修正备注');
  }
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});
