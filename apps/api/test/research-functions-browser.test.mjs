import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';

test('functions panel exposes large actions, explicit disabled reasons and imported-only request payload', {skip:process.env.RUN_FUNCTIONS_BROWSER_TESTS!=='1',timeout:60000},async()=>{
  const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});await server.listen();let browser;
  try{
    browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});
    const page=await browser.newPage({viewport:{width:1280,height:900}});
    page.on('pageerror',error=>process.stderr.write(`Functions fixture: ${error.message}\n`));
    const url=`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html`;
    await page.goto(url);await page.getByRole('button',{name:'项目功能',exact:true}).click();
    const analyze=page.getByRole('button',{name:/分析已导入文献/});await analyze.waitFor();
    assert.equal(await page.locator('.research-function-card').count(),7);
    assert.equal(await page.getByRole('link',{name:/实验结果/}).getAttribute('href'),'/mcp?projectId=fixture&view=experiments');
    assert.equal(await page.getByRole('link',{name:/贝叶斯优化/}).getAttribute('href'),'/mcp?projectId=fixture&view=optimization');
    const box=await analyze.boundingBox();assert.ok(box.height>=88&&box.width>=250);
    await page.screenshot({path:'/tmp/auto-r-functions-panel.png'});
    await analyze.click();
    await page.waitForFunction(()=>!!sessionStorage.getItem('function-request'));
    const request=JSON.parse(await page.evaluate(()=>sessionStorage.getItem('function-request')));
    assert.equal(request.sourceMode,'imported');assert.equal(request.onlineAllowed,false);
    await page.getByText('任务正在处理，请等待完成或暂停。',{exact:true}).first().waitFor();assert.equal(await analyze.isDisabled(),true);
    await page.getByRole('button',{name:/下载与导入/}).click();await page.getByRole('button',{name:'返回功能',exact:true}).waitFor();
    await page.getByRole('button',{name:'返回功能',exact:true}).click();
    await page.goto(url+'?empty=1');await page.getByRole('button',{name:'项目功能',exact:true}).waitFor();
    // The previously open functions panel is now restored across reloads.
    if(!(await page.getByRole('button',{name:'项目功能',exact:true}).getAttribute('class')).includes('is-active'))await page.getByRole('button',{name:'项目功能',exact:true}).click();
    await page.getByText('尚无可读全文，请先导入 PDF 或完成 OCR。',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:/分析已导入文献/}).isDisabled(),true);
    assert.equal(await page.locator('.research-function-card').count(),7);
    await page.setViewportSize({width:480,height:850});assert.equal(await page.locator('.chat-functions-tab span').isVisible(),true);
  }finally{await browser?.close();await server.close();}
});
