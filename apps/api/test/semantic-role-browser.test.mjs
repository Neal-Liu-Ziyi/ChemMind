import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {semanticRoleChoices} from '../src/services/semantic-role-drafts.mjs';
test('role review preserves corrections across conflicts, exposes originals and restores generation status',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const quote='We used ethanol as an internal standard for GC.',role={id:'ROLE-1',subjectText:'ethanol',statedRole:'solvent',usageContext:'reaction',assertion:'affirmed',origin:'this-study',basis:'explicit',explanation:'Synthetic model draft requiring correction.',evidence:{quote,pages:[2]}};
  const batches=new Map();let latest='',requests=0,conflict=true,current=true,hold=false,release,reviewed;
  const view=id=>{const draft=batches.get(id);return {contextHash:'context',canGenerate:current,busy:[...batches.values()].some(b=>b.state==='running'),reason:null,sources:[{id:'C',text:quote,pages:[2]}],suggestedSourceIds:['C'],omitted:0,classificationOptions:semanticRoleChoices,history:[...batches.values()].reverse().map(b=>({id:b.id,state:b.state,created_at:'2026-09-14T00:00:00Z'})),draft:draft?{...draft,current}:null};};
  await page.route('**/api/projects/P/literature/D/semantic-roles**',async route=>{const request=route.request(),url=new URL(request.url());
   if(request.method()==='GET')return route.fulfill({json:view(url.searchParams.get('draft')||latest)});
   if(url.pathname.endsWith('/cancel')){const batch=batches.get(latest);batch.state='cancelled';batch.cancelRequested=true;release();return route.fulfill({json:batch});}
   if(url.pathname.endsWith('/review')){const body=request.postDataJSON(),batch=batches.get(latest);reviewed=body;if(conflict){conflict=false;batch.reviews=[{role_id:role.id,version:1,decision:'rejected',classification:body.classification,reason:'Concurrent fixture review.'}];return route.fulfill({status:409,json:{error:'审阅已有新版本，请刷新后核对。'}});}assert.equal(body.expectedVersion,1);const saved={role_id:role.id,version:2,decision:body.decision,classification:body.classification,reason:body.reason};batch.reviews.unshift(saved);return route.fulfill({json:saved});}
   requests++;latest=`B${requests}`;const batch={id:latest,state:hold?'running':'completed',cancelRequested:false,inputHash:'input',sourceExcerpts:[{id:'C',text:quote,pages:[2]}],error:null,receipt:{usage:{total_tokens:120}},output:hold?null:{drafts:[role],rejected:[]},reviews:[]};batches.set(latest,batch);if(hold)await new Promise(resolve=>{release=resolve;});return route.fulfill({json:batch});
  });
  const open=async()=>{await page.getByText('模型角色草稿',{exact:true}).click();await page.getByRole('button',{name:'生成角色草稿',exact:true}).waitFor();};
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/semantic-roles.html`);await open();await page.getByRole('button',{name:'生成角色草稿',exact:true}).click();await page.locator('summary').filter({hasText:'ethanol ·'}).click();
  assert.match(await page.getByRole('link',{name:'原文页 2',exact:true}).getAttribute('href'),/file#page=2$/);await page.getByLabel('用途',{exact:true}).selectOption('internal-standard');await page.getByLabel('使用语境',{exact:true}).selectOption('analytical');await page.getByLabel('审阅理由',{exact:true}).fill('已按原文纠正为分析内标。');
  const confirm=page.getByLabel('我已对照原文核对这条用途表述。',{exact:true}),save=page.getByRole('button',{name:'保存核对结果',exact:true});assert.equal(await save.isDisabled(),true);await confirm.check();assert.equal(await confirm.isChecked(),true);await save.click();await page.getByText('审阅已有新版本，请刷新后核对。',{exact:true}).waitFor();assert.equal(await page.getByLabel('审阅理由',{exact:true}).inputValue(),'已按原文纠正为分析内标。');assert.equal(await page.getByLabel('用途',{exact:true}).inputValue(),'internal-standard');
  await page.getByRole('button',{name:'重新核对审阅版本',exact:true}).click();await confirm.check();await save.click();await page.locator('summary').filter({hasText:'已核对用途表述'}).waitFor();assert.equal(reviewed.classification.usageContext,'analytical');assert.equal(reviewed.researcherConfirmed,true);
  current=false;await page.getByRole('button',{name:'刷新状态',exact:true}).click();await page.getByText('来源已变化，旧草稿及审阅记录保留为历史。',{exact:true}).waitFor();assert.equal(await save.isDisabled(),true);
  current=true;hold=true;await page.getByRole('button',{name:'刷新状态',exact:true}).click();await page.getByRole('button',{name:'生成角色草稿',exact:true}).click();await page.getByRole('button',{name:'停止生成',exact:true}).click();await page.getByText('生成已停止；保留的输出仅作为历史。',{exact:true}).waitFor();
  await page.reload();await open();await page.getByText('生成已停止；保留的输出仅作为历史。',{exact:true}).waitFor();assert.equal(requests,2);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});
