import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {semanticRoleChoices} from '../src/services/semantic-role-drafts.mjs';
test('entry association preserves conflict edits, requires renewed confirmation and restores history on mobile',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const quote='We used ethanol as solvent.',classification={role:'solvent',usageContext:'reaction',assertion:'affirmed',origin:'this-study',basis:'explicit'},role={id:'R',subjectText:'ethanol',statedRole:'solvent',...classification,explanation:'Synthetic interpretation',evidence:{quote,pages:[2]}};
  let latest=null,history=[],conflict=true,hash='H',posted=[];
  const association=()=>({canAssign:true,roleReviewId:'RV',candidates:[{entryId:'E',entryHash:hash,snapshot:{fields:[{raw:'75%',header:'Isolated yield'}],evidence:[{quote:'The isolated yield was 75%.',pages:[3]}]}}],omitted:0,latest,history});
  await page.route('**/api/projects/P/literature/D/semantic-roles**',async route=>{
   const req=route.request();
   if(new URL(req.url()).pathname.endsWith('/entry-association')){
    if(req.method()==='GET')return route.fulfill({json:association()});
    const body=req.postDataJSON();posted.push(body);assert.equal(body.confirmed,true);
    if(conflict){conflict=false;latest={version:1,binding:null,reason:'Concurrent change.'};history=[latest];return route.fulfill({status:409,json:{error:'关联已有新版本，请刷新后重新核对。'}});}
    assert.equal(body.expectedVersion,latest?.version||0);latest={version:body.expectedVersion+1,binding:body.entryId?{entry:{id:body.entryId}}:null,current:!!body.entryId,reason:body.reason};history.unshift(latest);return route.fulfill({json:latest});
   }
   return route.fulfill({json:{contextHash:'X',canGenerate:true,busy:false,reason:null,sources:[{id:'C',text:quote,pages:[2]}],suggestedSourceIds:['C'],omitted:0,classificationOptions:semanticRoleChoices,history:[{id:'B',state:'completed',created_at:'2026-09-14T00:00:00Z'}],draft:{id:'B',state:'completed',current:true,inputHash:'I',receipt:{usage:{total_tokens:1}},output:{drafts:[role],rejected:[]},reviews:[{role_id:'R',version:1,classification,decision:'accepted',reason:'Checked source.'}]}}});
  });
  const open=async()=>{await page.getByText('模型角色草稿',{exact:true}).click();await page.locator('summary').filter({hasText:'ethanol ·'}).click();await page.getByText('关联文献实验条目',{exact:true}).click();await page.getByLabel('文献实验条目',{exact:true}).waitFor();};
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/semantic-roles.html`);await open();
  const select=page.getByLabel('文献实验条目',{exact:true}),reason=page.getByLabel('关联理由',{exact:true}),confirm=page.getByLabel('我已核对两处原文，确认本次关联变更。',{exact:true}),save=page.getByRole('button',{name:'保存条目关联',exact:true});
  await select.selectOption('E');await page.getByText('The isolated yield was 75%.',{exact:true}).waitFor();await reason.fill('已核对用途原文与结果条目。');assert.equal(await save.isDisabled(),true);await confirm.check();await save.click();await page.getByText('关联已有新版本，请刷新后重新核对。',{exact:true}).waitFor();assert.equal(await reason.inputValue(),'已核对用途原文与结果条目。');assert.equal(await confirm.isChecked(),false);
  await confirm.check();await save.click();await page.getByText('当前关联 · E',{exact:true}).waitFor();assert.equal(posted[1].expectedVersion,1);
  await page.reload();await open();assert.equal(await select.inputValue(),'E');await reason.fill('再次检查版本。');await confirm.check();hash='H2';await page.getByRole('button',{name:'刷新条目版本',exact:true}).click();assert.equal(await confirm.isChecked(),false);assert.equal(await save.isDisabled(),true);
  await reason.fill('撤回测试关联。');await confirm.check();await page.getByRole('button',{name:'撤回关联',exact:true}).click();await page.getByText('关联历史',{exact:true}).click();await page.getByText('v3 · 已撤回：撤回测试关联。',{exact:true}).waitFor();assert.equal(posted.at(-1).entryId,null);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2));assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});
