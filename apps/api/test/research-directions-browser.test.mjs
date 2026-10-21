import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {prepareDirections} from '../src/services/research-direction-policy.mjs';
import {source,output} from './fixtures/research-direction-fixtures.mjs';

test('automatic branch cards are quiet when empty, show evidence, retain decisions and open child projects',
 {skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:60000},async()=>{
 const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});let browser;
 try{
  await server.listen();browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[],writes=[];
  page.on('pageerror',e=>errors.push(e.message));
  let status={origin:null,runs:[]};
  await page.route('**/api/projects/P/research-directions**',route=>{
   if(route.request().method()==='POST'){
    const body=route.request().postDataJSON();writes.push(body);
    const decision={action:body.action,...(body.action==='continued'?{projectId:'CHILD',sessionId:'S-CHILD'}:{})};status.runs[0].decisions[body.branchId]=decision;
    return route.fulfill({json:decision});
   }
   return route.fulfill({json:status});
  });
  const url=`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-directions.html`;
  await page.goto(url);await page.waitForResponse(r=>r.url().includes('/research-directions'));
  assert.equal(await page.getByRole('region',{name:'研究方向建议'}).count(),0);
  status={origin:null,runs:[{id:'DIR',current:true,result:prepareDirections(output,[source]),decisions:{}}]};
  await page.reload();await page.getByRole('heading',{name:'值得探索的研究分支'}).waitFor();
  assert.equal(await page.getByRole('switch').count(),0);
  await page.getByText('依据、不确定性与验证方式',{exact:true}).click();
  assert.equal(await page.getByRole('link',{name:'Synthetic test evidence · p.1'}).count(),1);
  for(const width of [1440,768,390]){await page.setViewportSize({width,height:1100});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`overflow at ${width}`);}
  await page.screenshot({path:'/tmp/autoresearch-directions-mobile.png'});
  await page.setViewportSize({width:1440,height:1100});
  await page.addStyleTag({content:':root{--surface:#17211d;--surface-subtle:#222e29;--ink:#eef4ef;--muted:#bbc8c0;--line:#47544c;--line-strong:#68776e;--accent:#62d2a6}body{background:#101713}'});
  await page.screenshot({path:'/tmp/autoresearch-directions-dark.png'});
  await page.getByRole('button',{name:'保留',exact:true}).click();await page.getByRole('button',{name:'已保留',exact:true}).waitFor();assert.equal(writes.at(-1).action,'saved');
  await page.getByRole('button',{name:'暂不考虑',exact:true}).click();await page.getByText('已保留及已处理的分支',{exact:false}).waitFor();
  assert.equal(await page.getByRole('heading',{name:'值得探索的研究分支'}).count(),0);
  await page.getByText('已保留及已处理的分支',{exact:false}).click();await page.getByRole('button',{name:'建立分支项目并继续'}).click();
  await page.waitForURL('**/workspace?projectId=CHILD&sessionId=S-CHILD');assert.equal(writes.at(-1).action,'continued');
  status.origin={projectId:'PARENT',name:'Parent research',title:'Branch'};status.runs=[];
  await page.goto(url);await page.getByRole('link',{name:'Parent research'}).waitFor();
  assert.match(await page.getByRole('link',{name:'Parent research'}).getAttribute('href'),/projectId=PARENT/);
  status={origin:null,runs:[{id:'DIR',current:false,result:prepareDirections(output,[source]),decisions:{D1:{action:'saved'}}}]};
  await page.reload();await page.getByText('已保留及已处理的分支',{exact:false}).click();assert.equal(await page.getByRole('button',{name:'建立分支项目并继续'}).isDisabled(),true);
  await page.goto(url+'?lang=en');await page.getByText('Saved and previous branches',{exact:false}).click();assert.equal(await page.getByRole('button',{name:'Create branch project and continue'}).count(),1);
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await server.close();}
});
