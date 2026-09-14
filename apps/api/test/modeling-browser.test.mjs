import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
test('training requires current snapshot readiness and renewed parameter confirmation, not historical or late checks',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});let browser;
 try{
  await server.listen();browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const readiness=id=>({snapshotId:id,snapshotName:id,ready:true,target:'yield-percent',algorithm:'ridge-regression',checks:[],blockers:[],warnings:[],counts:{train:9,test:3,features:2}});
  const snapshots=['A','B'].map(id=>({id,name:id,target:'yield-percent',informationCutoff:'2026-09-01T00:00:00Z',metrics:{totalCount:0,includedCount:0,excludedCount:0,trainCount:0,testCount:0,groupCount:0,splitReady:true},rows:[],sourceValidation:{available:id==='A',checks:[]}}));
  const run={id:'OLD',name:'Historical run',snapshotId:'A',snapshotName:'A',target:'yield-percent',algorithm:'ridge-regression',readiness:readiness('A'),metrics:{},diagnostics:{},uncertainty:{},createdAt:'2026-09-01T00:00:00Z'};
  let delay=true,release,requested;const seen=new Promise(resolve=>{requested=resolve;});let trainRequests=0,frozenRequest;
  await page.route('**/api/projects/P/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path.endsWith('/baseline-readiness')){if(delay){requested();await new Promise(resolve=>{release=resolve;});}return route.fulfill({json:{readiness:readiness(path.split('/').at(-2))}});}
   if(path.endsWith('/modeling-datasets/preview'))return route.fulfill({json:{...snapshots[0],previewHash:'a'.repeat(64),metrics:{...snapshots[0].metrics,includedCount:1}}});
   if(path.endsWith('/modeling-datasets')){if(route.request().method()==='POST'){frozenRequest=route.request().postDataJSON();return route.fulfill({json:{snapshot:snapshots[0]}});}return route.fulfill({json:{snapshots}});}
   if(path.endsWith('/baseline-model-runs')){if(route.request().method()==='POST')trainRequests++;return route.fulfill({json:{runs:[run]}});}
   if(path.endsWith('/baseline-model-runs/OLD'))return route.fulfill({json:{run}});
   return route.fulfill({json:{snapshot:snapshots.find(s=>path.endsWith('/'+s.id))}});
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/modeling.html`);
  await page.getByRole('heading',{name:'建模数据集与基线机器学习',exact:true}).waitFor({timeout:5000}).catch(async error=>{throw new Error(`${error.message}; page errors: ${errors.join('; ')}; body: ${await page.locator('body').innerText()}`);});
  const select=page.getByRole('combobox',{name:/冻结快照/}),check=page.getByRole('button',{name:'检查就绪状态',exact:true}),train=page.getByRole('button',{name:'训练基线模型',exact:true}),confirm=page.getByRole('checkbox').last();
  await select.selectOption('A',{timeout:5000}).catch(async error=>{throw new Error(`${error.message}; page errors: ${errors.join('; ')}; body: ${await page.locator('body').innerText()}`);});await check.click();await seen;await select.selectOption('B');const response=page.waitForResponse(r=>r.url().endsWith('/A/baseline-readiness'));release();await response;delay=false;
  await page.getByRole('alert').getByText(/快照来源已失效/).waitFor();await confirm.check();assert.equal(await train.isEnabled(),false);
  await check.click();await page.getByRole('status').getByText('当前快照已通过就绪检查。',{exact:true}).waitFor();await confirm.check();assert.equal(await train.isEnabled(),false,'Known unavailable snapshot cannot train even after a stale pass');
  await select.selectOption('A');await check.click();await page.locator('.baseline-readiness').waitFor();await confirm.check();assert.equal(await train.isEnabled(),true);
  await page.getByLabel('随机种子',{exact:true}).fill('42');assert.equal(await confirm.isChecked(),false);assert.equal(await train.isEnabled(),false);
  await confirm.check();assert.equal(await train.isEnabled(),true);await page.getByRole('button',{name:/Historical run/}).click();await confirm.check();assert.equal(await train.isEnabled(),false,'Historical readiness is not current authorization');
  assert.equal(trainRequests,0);assert.deepEqual(errors,[]);
  const preview=page.getByRole('button',{name:'预览数据行',exact:true}),freeze=page.getByRole('button',{name:'冻结快照',exact:true}),freezeConfirm=page.getByRole('checkbox').first();
  await preview.click();await page.getByRole('status').getByText(/eligible row/).waitFor();await freezeConfirm.check();assert.equal(await freeze.isEnabled(),true);
  await page.getByRole('combobox',{name:/留出比例/}).selectOption('0.3');assert.equal(await freezeConfirm.isChecked(),false);assert.equal(await freeze.isEnabled(),false);
  await preview.click();await page.getByRole('status').getByText(/eligible row/).waitFor();await freezeConfirm.check();await freeze.click();await page.getByRole('status').getByText(/immutable modeling snapshot/).waitFor();assert.equal(frozenRequest.previewHash,'a'.repeat(64));assert.equal(frozenRequest.testFraction,0.3);assert.equal(frozenRequest.confirmed,true);assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});
