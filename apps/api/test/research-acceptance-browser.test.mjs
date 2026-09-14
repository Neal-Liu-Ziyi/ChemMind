import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
test('researcher acceptance requires recovery and explicit review, preserves entered reasons on conflicts',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:390,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>sessionStorage.setItem('research-acceptance-fixture',JSON.stringify({status:'incomplete',snapshotHash:'snapshot-1',technicalReady:false,editable:true,missing:['重启恢复已验证','研究人员已审阅完整证据—行动—结果链'],gates:{restartRecovery:false},recovery:null,review:null,evidence:{approval:{planned:4},results:Array.from({length:4},(_,i)=>({id:`R${i}`,version:1,usable:true,recordingMode:'prospective',originalFilesVerified:true})),analyses:[{id:'A',current:true}],planVersion:3,filesBounded:false}})));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html`);await page.getByRole('button',{name:'研究进展',exact:true}).click();await page.getByText('研究周期验收',{exact:true}).click();
  const panel=page.locator('.research-acceptance-panel');assert.equal(await panel.getByRole('button',{name:'保存验收审阅',exact:true}).isEnabled(),false);
  await panel.getByRole('button',{name:'核验保存与恢复',exact:true}).click();await panel.getByText('新进程读取的记录与原始文件校验一致。',{exact:true}).waitFor();
  await panel.getByLabel('本轮预期',{exact:true}).fill('区分两个解释');await panel.getByLabel('实际结果',{exact:true}).fill('获得四条可核对的结果');await panel.getByLabel('仍存限制',{exact:true}).fill('需扩大独立重复范围');await panel.getByLabel('验收说明',{exact:true}).fill('逐项核对了来源、结果与后续计划。');await panel.getByLabel('验收决定',{exact:true}).selectOption('accepted');
  assert.equal(await panel.getByRole('button',{name:'保存验收审阅',exact:true}).isEnabled(),false);
  await panel.getByRole('checkbox').check();await panel.getByRole('button',{name:'保存验收审阅',exact:true}).click();await panel.getByText('已保存本次快照的验收审阅。',{exact:true}).waitFor();
  const request=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('research-acceptance-request')));assert.equal(request.body.researcherConfirmed,true);assert.equal(request.body.decision,'accepted');assert.equal(request.body.snapshotHash,'snapshot-1');
  await page.evaluate(()=>{const s=JSON.parse(sessionStorage.getItem('research-acceptance-fixture'));s.snapshotHash='snapshot-2';s.status='incomplete';s.technicalReady=false;s.evidence.material={changed:true,sourcesAvailable:true,changes:[{key:'hypothesisRelations',previousBindingMissing:true,knownContentChanged:true}]};s.recovery=null;s.review.stale=true;sessionStorage.setItem('research-acceptance-fixture',JSON.stringify(s));});
  await panel.getByLabel('验收说明',{exact:true}).fill('保留这段尚未提交的新说明');await panel.getByRole('checkbox').check();await panel.getByRole('button',{name:'保存验收审阅',exact:true}).click();await panel.getByRole('alert').getByText('Research records changed',{exact:true}).waitFor();assert.equal(await panel.getByLabel('验收说明',{exact:true}).inputValue(),'保留这段尚未提交的新说明');
  await panel.getByRole('button',{name:'刷新验收依据',exact:true}).click();await panel.getByText(/依据已变化，先前验收仅作为历史记录/).waitFor();assert.equal(await panel.getByRole('button',{name:'保存验收审阅',exact:true}).isEnabled(),false);
  await page.getByText(/旧批准记录未保留这项绑定信息，需要重新核对。/).waitFor();await page.getByText(/原来已记录的内容也有变化/).waitFor();assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }finally{await browser?.close();await server.close();}
});
