import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';

test('download inbox uses browser directory handles, waits for completion and remembers imported files across reload', {skip:process.env.RUN_DOWNLOAD_INBOX_BROWSER_TESTS!=='1',timeout:60000},async()=>{
  const root=fileURLToPath(new URL('../../web',import.meta.url));
  const server=await createServer({root,configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});
  await server.listen();
  let browser;
  try{
    browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});
    const page=await browser.newPage();
    page.on('pageerror',error=>process.stderr.write(`Browser fixture error: ${error.message}\n`));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/download-inbox.html`);
    await page.getByRole('button',{name:'下载文件夹',exact:true}).click();
    await page.getByRole('button',{name:'选择下载文件夹',exact:true}).click();
    await page.getByText('test-papers · 自动导入已开启',{exact:true}).waitFor();
    assert.equal(await page.locator('#posts').innerText(),'0');
    await page.getByRole('button',{name:'模拟下载中',exact:true}).click();
    await page.getByText('等待下载完成…',{exact:true}).waitFor();
    await page.waitForTimeout(8500);assert.equal(await page.locator('#posts').innerText(),'0');
    await page.getByRole('button',{name:'下载文件夹',exact:true}).click();
    await page.getByRole('button',{name:'模拟下载完成',exact:true}).click();
    await page.waitForFunction(()=>document.getElementById('posts')?.textContent==='1',{},{timeout:15000});
    await page.getByRole('button',{name:'下载文件夹',exact:true}).click();await page.getByRole('region',{name:'下载文件夹自动导入'}).getByText('已导入',{exact:true}).waitFor();assert.equal(await page.locator('#posts').innerText(),'1');
    await page.reload();await page.getByRole('button',{name:/^下载文件夹/}).click();await page.getByText('test-papers · 自动导入已开启',{exact:true}).waitFor();
    await page.waitForTimeout(8500);assert.equal(await page.locator('#posts').innerText(),'1');
    await page.getByRole('button',{name:'暂停',exact:true}).click();
    await page.getByText('test-papers · 已暂停',{exact:true}).waitFor();
    await page.getByRole('button',{name:'切换项目',exact:true}).click();
    await page.getByRole('button',{name:'下载文件夹',exact:true}).click();
    await page.getByRole('button',{name:'选择下载文件夹',exact:true}).waitFor();
    await page.waitForTimeout(4500);assert.equal(await page.locator('#posts').innerText(),'1');
  }finally{await browser?.close();await server.close();}
});
