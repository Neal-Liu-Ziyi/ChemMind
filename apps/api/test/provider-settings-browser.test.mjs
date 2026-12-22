import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
test('provider settings edit, check and save without storing or displaying secrets',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});let browser;
 try{
  await server.listen();
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  let saved={baseUrl:'https://old.example/v1',model:'model',keyConfigured:true,revision:'1'},checked;
  let ready=false;
  await page.route('**/api/auth/session',route=>route.fulfill({json:{authenticated:true,user:{id:'test-admin',username:'test-admin',role:'admin',status:'active'}}}));
  await page.route('**/api/settings/model-provider**',async route=>{const req=route.request();if(req.method()==='POST'){const body=req.postDataJSON();if(req.url().endsWith('/check')){checked=body;return route.fulfill({json:{ok:true,verified:'chat-adapter',chatReady:ready,saveRequired:!ready,restartRequired:!ready}});}saved={baseUrl:body.baseUrl,model:body.model,keyConfigured:true,revision:'2'};}return route.fulfill({json:saved});});
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/provider-settings.html`);
  const panel=page.locator('.provider-settings-form');await panel.getByLabel('API 地址',{exact:true}).fill('https://new.example/custom');await panel.getByLabel('模型名称',{exact:true}).fill('new-model');
  const key=panel.locator('input[type=password]');assert.equal(await key.inputValue(),'');assert.equal(await key.getAttribute('placeholder'),'••••••••••••••••');await panel.getByText('已配置，留空保留现有密钥',{exact:true}).waitFor();await key.fill('synthetic-test-key');await panel.getByText('已输入新密钥，尚未保存',{exact:true}).waitFor();
  await panel.getByRole('button',{name:'检查连接',exact:true}).click();await panel.getByRole('status').waitFor();assert.equal(checked.baseUrl,'https://new.example/custom');assert.equal(checked.apiKey,'synthetic-test-key');
  await panel.getByText('聊天兼容性验证通过。请保存配置并重启服务后使用。',{exact:true}).waitFor();
  await panel.getByRole('button',{name:'保存设置',exact:true}).click();await panel.getByText('已保存。重启本机服务后生效。',{exact:true}).waitFor();assert.equal(await key.inputValue(),'');assert.equal(saved.baseUrl,'https://new.example/custom');
  ready=true;await panel.getByRole('button',{name:'检查连接',exact:true}).click();await panel.getByText('验证通过，聊天模型已就绪。',{exact:true}).waitFor();
  assert.ok(!(await page.locator('body').innerText()).includes('synthetic-test-key'));assert.ok(!(await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}))).includes('synthetic-test-key'));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});
