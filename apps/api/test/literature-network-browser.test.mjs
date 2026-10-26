import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {buildLiteratureNetwork,networkCsv} from '../src/services/literature-network.mjs';
import {renderLiteratureNetworkSvg} from '../src/services/literature-network-svg.mjs';
// Access the renderer instance only in this browser test; interact through actual pointer events.
const state=page=>page.evaluate(()=>{const c=document.querySelector('.literature-network-canvas'),cy=c._cyreg.cy;return {zoom:cy.zoom(),pan:cy.pan(),nodes:cy.nodes().map(n=>({id:n.id(),p:n.position(),r:n.renderedPosition()})),curve:cy.edges().first().controlPoints(),style:cy.edges().first().style('curve-style')};});
const geometry=page=>page.evaluate(()=>{const c=document.querySelector('.literature-network-canvas'),l=document.querySelector('.literature-network-fixed-legend'),b=c.getBoundingClientRect();return {width:b.width,height:b.height,legendWidth:l.getBoundingClientRect().width,legendHeight:l.getBoundingClientRect().height,legendOffset:l.getBoundingClientRect().top-b.top,font:getComputedStyle(l.querySelector('span')).fontSize,scrollWidth:document.documentElement.scrollWidth};});
const downloadBytes=async(page,name)=>{const event=page.waitForEvent('download');await page.getByRole('button',{name,exact:true}).click();const download=await event,stream=await download.createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);return Buffer.concat(chunks);};

test('palette and highlight exports match the live view, survive close, and clear without baking in dimmed styles',{skip:process.env.RUN_NETWORK_BROWSER_TESTS!=='1',timeout:45000},async()=>{
  const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});
  await server.listen();let browser;
  try{
    browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1500,height:1000}}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const documents=['Alkenes photoredox catalysis','Alkynes carboxylic acids'].flatMap((text,i)=>[0,1].map(j=>({id:`${i}-${j}`,title:`Paper ${i}-${j}`,parsed:true,hasAbstract:true,sources:[{id:`${i}-${j}`,documentId:`${i}-${j}`,text,kind:'abstract',pages:[1]}]})));
    const graph={...buildLiteratureNetwork(documents),projectId:'P',generatedAt:new Date().toISOString()},result={graph,svg:renderLiteratureNetworkSvg(graph),nodesCsv:networkCsv(graph,'nodes'),edgesCsv:networkCsv(graph,'edges')};
    await page.route('**/api/projects/P/literature-network',r=>r.fulfill({json:result}));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/literature-network.html`);
    await page.getByText('文献主题网络 · 论文图导出',{exact:true}).click();await page.getByRole('button',{name:'生成／更新网络图',exact:true}).click();await page.getByRole('button',{name:'查看网络图 · 全屏',exact:true}).click();
    const palette=page.getByLabel('配色',{exact:true});await palette.selectOption('set2');
    const before=await state(page);await palette.selectOption('dark2');assert.deepEqual((await state(page)).nodes,before.nodes,'colour changes must not move or resize nodes');
    const group=page.locator('.network-community').first();await group.locator('summary').click();await group.getByRole('button',{name:'高亮此组',exact:true}).click();
    const live=await page.evaluate(()=>{const cy=document.querySelector('.literature-network-canvas')._cyreg.cy;return {nodes:cy.nodes().map(n=>({id:n.id(),opacity:n.style('opacity'),color:n.data('color')})),edges:cy.edges().map(e=>({source:e.data('source'),target:e.data('target'),opacity:e.style('opacity')}))};});
    assert.ok(live.nodes.some(n=>n.opacity==='0.12'));assert.ok(live.nodes.some(n=>n.opacity==='1'));
    await page.getByText('下载图与来源数据',{exact:true}).click();
    const snapshot=(await downloadBytes(page,'下载可编辑 SVG')).toString();
    const extracted=await page.evaluate(svg=>{const root=new DOMParser().parseFromString(svg,'image/svg+xml');return {nodes:[...root.querySelectorAll('circle[data-node-id]')].map(n=>({id:n.getAttribute('data-node-id'),opacity:n.getAttribute('opacity'),color:n.getAttribute('fill')})),edges:[...root.querySelectorAll('path[data-source]')].map(e=>({source:e.getAttribute('data-source'),target:e.getAttribute('data-target'),opacity:e.getAttribute('stroke-opacity')})),viewport:root.documentElement.getAttribute('data-viewport')?.split(' ').map(Number)};},snapshot);
    assert.deepEqual(extracted.nodes,live.nodes);assert.deepEqual(extracted.edges,live.edges);assert.ok(snapshot.includes('data-palette="dark2"'));
    const pdfBytes=await downloadBytes(page,'下载 PDF · 仅网络图');const {getDocument,OPS}=await import('pdfjs-dist/legacy/build/pdf.mjs');
    const task=getDocument({data:new Uint8Array(pdfBytes),useSystemFonts:true}),pdf=await task.promise,pdfPage=await pdf.getPage(1),viewport=pdfPage.getViewport({scale:1});
    // Camera changes must not crop labels or change the exported page dimensions.
    await page.evaluate(()=>{const cy=document.querySelector('.literature-network-canvas')._cyreg.cy;cy.zoom(cy.zoom()*2);cy.pan({x:-700,y:-500});});
    const zoomedBytes=await downloadBytes(page,'下载 PDF · 仅网络图');
    const zoomedTask=getDocument({data:new Uint8Array(zoomedBytes),useSystemFonts:true}),zoomedPdf=await zoomedTask.promise,zoomedPage=await zoomedPdf.getPage(1);
    assert.deepEqual(zoomedPage.getViewport({scale:1}).viewBox,viewport.viewBox,'PDF must fit the complete graph independently of zoom/pan');
    assert.deepEqual((await zoomedPage.getTextContent()).items.map(i=>i.str),(await pdfPage.getTextContent()).items.map(i=>i.str));
    await zoomedTask.destroy();
    await page.evaluate(s=>{const cy=document.querySelector('.literature-network-canvas')._cyreg.cy;cy.zoom(s.zoom);cy.pan(s.pan);},before);
    const ops=await pdfPage.getOperatorList(),states=ops.fnArray.flatMap((op,i)=>op===OPS.setGState?ops.argsArray[i]:[]).flat();
    assert.ok(states.some(([key,value])=>['ca','CA'].includes(key)&&value>0&&value<=0.12),'PDF must paint dimmed content transparently');
    assert.ok(!ops.fnArray.some(op=>[OPS.paintImageXObject,OPS.paintInlineImageXObject,OPS.paintImageMaskXObject].includes(op)),'graph must remain vector for resolution-independent printing at 600 dpi and above');
    assert.ok(!(await pdfPage.getTextContent()).items.some(i=>/Cluster|Ochiai/.test(i.str||'')));await task.destroy();
    await page.getByRole('button',{name:'退出全屏 · Esc'}).click();assert.equal((await downloadBytes(page,'下载可编辑 SVG')).toString(),snapshot,'outside download keeps the last visible highlight state');
    await page.getByRole('button',{name:'查看网络图 · 全屏'}).click();await page.getByRole('button',{name:'取消高亮',exact:true}).click();
    assert.equal(await palette.inputValue(),'dark2');
    const restored=await page.evaluate(()=>{const cy=document.querySelector('.literature-network-canvas')._cyreg.cy;return {dimmed:cy.elements('.network-dimmed').length,selected:cy.elements(':selected').length,edges:cy.edges().map(e=>Number(e.style('opacity')))};});
    assert.equal(restored.dimmed,0);assert.equal(restored.selected,0);assert.ok(restored.edges.every(v=>v>0.12),'reopening must not permanently bake in faded edge opacity');
    await page.getByRole('searchbox').fill('alkenes');await page.waitForFunction(()=>document.querySelector('.literature-network-canvas')._cyreg.cy.elements('.network-dimmed').length>0);
    await page.locator('.interactive-literature-network').getByRole('button',{name:'取消高亮'}).click();assert.equal(await page.getByRole('searchbox').inputValue(),'');assert.equal(await page.locator('.network-insights').getByRole('button',{name:'取消高亮'}).count(),0);
    assert.deepEqual(errors,[]);
  }finally{await browser?.close();await server.close();}
});
test('actual SourcesPage keeps exactly one network entry across parent refreshes and project changes',{skip:process.env.RUN_NETWORK_BROWSER_TESTS!=='1',timeout:45000},async()=>{
  const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});
  await server.listen();let browser;
  try {
    browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage(),keyWarnings=[];
    page.on('console',message=>{if(/same key|unique.*key/i.test(message.text()))keyWarnings.push(message.text());});
    await page.route('**/api/**',route=>route.fulfill({json:{documents:[],tasks:[],enabled:true,items:[],files:[],folders:[]}}));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/literature-network.html?sources=1`);
    await page.getByRole('heading',{name:'文献与来源',exact:true}).waitFor();
    for(let i=0;i<6;i++)await page.getByRole('button',{name:'刷新项目数据',exact:true}).click();
    assert.equal(await page.locator('.sources-page .literature-network-panel').count(),1,'polling/parent updates must not accumulate panels');
    for(let i=0;i<3;i++)await page.getByRole('button',{name:'切换测试项目',exact:true}).click();
    assert.equal(await page.locator('.sources-page .literature-network-panel').count(),1);
    await page.getByText('更多工具',{exact:true}).click();await page.getByRole('button',{name:'研究计划与已归档文献',exact:true}).click();
    assert.equal(await page.locator('.literature-network-panel').count(),1,'legacy library must not add a duplicate');
    assert.deepEqual(keyWarnings,[]);
  }finally{await browser?.close();await server.close();}
});
test('fixed graph viewport and legend survive zoom/pan; actual nodes drag at zoom and export curved edges',{skip:process.env.RUN_NETWORK_BROWSER_TESTS!=='1',timeout:45000},async()=>{
  const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});
  let browser;await server.listen();
  try {
    browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage({viewport:{width:1200,height:1000}}),errors=[],requests=[];
    page.on('pageerror',error=>errors.push(error.message));
    const documents=['one','two'].map(id=>({id,title:`Paper ${id}`,parsed:true,hasAbstract:true,sources:[{id,documentId:id,text:'Abstract: Alkenes and photoredox catalysis',kind:'abstract',pages:[1]}]}));
    const graph={...buildLiteratureNetwork(documents),projectId:'P',generatedAt:new Date().toISOString()};
    const result={graph,svg:renderLiteratureNetworkSvg(graph),nodesCsv:networkCsv(graph,'nodes'),edgesCsv:networkCsv(graph,'edges')};
    await page.route('**/api/projects/P/literature-network',route=>{requests.push(route.request().postDataJSON());return route.fulfill({json:result});});
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/literature-network.html`);
    await page.getByText('文献主题网络 · 论文图导出',{exact:true}).click();await page.getByRole('button',{name:'生成／更新网络图',exact:true}).click();
    await page.getByRole('button',{name:'查看网络图 · 全屏',exact:true}).waitFor();
    assert.equal(await page.locator('.literature-network-canvas').count(),0,'normal page must not capture wheel events');
    await page.getByRole('button',{name:'查看网络图 · 全屏',exact:true}).click();
    const canvas=page.locator('.literature-network-canvas');await canvas.locator('canvas').first().waitFor();
    await page.waitForFunction(()=>!!document.querySelector('.literature-network-canvas')?._cyreg?.cy?.nodes().length);
    assert.equal((await state(page)).nodes.length,graph.nodes.length);assert.equal((await state(page)).style,'unbundled-bezier');
    assert.equal(requests[0].scope,'title-abstract');assert.equal(requests[0].maxNodes,40);
    const initial=await state(page),fixed=await geometry(page);
    const spacing=page.getByRole('slider',{name:'布局疏密',exact:true});
    assert.equal(await spacing.inputValue(),'1.3');
    await spacing.fill('1.8');const spread=await state(page);
    assert.notDeepEqual(spread.nodes.map(n=>n.p),initial.nodes.map(n=>n.p));
    assert.equal(spread.nodes.length,initial.nodes.length);
    assert.equal(spread.zoom,initial.zoom,'spacing must never auto-fit and shrink nodes or labels');assert.deepEqual(spread.pan,initial.pan);
    await spacing.fill('1.3');assert.deepEqual((await state(page)).nodes.map(n=>n.p),initial.nodes.map(n=>n.p));
    for(let i=0;i<4;i++)await page.getByRole('button',{name:'放大',exact:true}).click();
    assert.ok((await state(page)).zoom>initial.zoom*2);assert.deepEqual(await geometry(page),fixed);
    for(let i=0;i<7;i++)await page.getByRole('button',{name:'缩小',exact:true}).click();assert.deepEqual(await geometry(page),fixed);
    await page.getByRole('button',{name:'显示全图',exact:true}).click();
    // Wheel zoom centred on the first node keeps it visible; drag it at that non-default zoom.
    await canvas.scrollIntoViewIfNeeded();await page.waitForTimeout(300);let box=await canvas.boundingBox(),before=await state(page),node=before.nodes[0];
    await page.mouse.move(box.x+node.r.x,box.y+node.r.y);await page.mouse.wheel(0,-130);
    await page.waitForFunction(z=>document.querySelector('.literature-network-canvas')._cyreg.cy.zoom()>z,before.zoom);
    assert.deepEqual(await geometry(page),fixed);
    before=await state(page);node=before.nodes[0];box=await canvas.boundingBox();
    await page.mouse.move(box.x+node.r.x,box.y+node.r.y);await page.mouse.down();await page.mouse.move(box.x+node.r.x+55,box.y+node.r.y+30,{steps:10});await page.mouse.up();
    const after=await state(page);assert.ok(Math.abs(after.nodes[0].p.x-node.p.x)>10);assert.ok(Math.abs((after.nodes[0].p.x-node.p.x)*before.zoom-55)<3);assert.deepEqual(after.nodes[1].p,before.nodes[1].p);assert.deepEqual(after.pan,before.pan);assert.notDeepEqual(after.curve,before.curve);
    // Background drag pans only; model coordinates and legend remain fixed.
    box=await canvas.boundingBox();await page.mouse.move(box.x+box.width/2,box.y+30);await page.mouse.down();await page.mouse.move(box.x+box.width/2+40,box.y+65,{steps:5});await page.mouse.up();
    const panned=await state(page);assert.notDeepEqual(panned.pan,after.pan);assert.deepEqual(panned.nodes.map(n=>n.p),after.nodes.map(n=>n.p));assert.deepEqual(await geometry(page),fixed);
    await page.getByText('下载图与来源数据',{exact:true}).click();
    const downloaded=page.waitForEvent('download');await page.getByRole('button',{name:'下载可编辑 SVG',exact:true}).click();const download=await downloaded;assert.equal(download.suggestedFilename(),'literature-network.svg');
    const stream=await download.createReadStream(),buffers=[];for await(const buffer of stream)buffers.push(buffer);const exported=Buffer.concat(buffers).toString();assert.ok(exported.includes(`cx="${after.nodes[0].p.x}"`));assert.ok(exported.includes(' Q '));assert.ok(exported.includes('id="legend"'));assert.equal(requests.length,1);
    assert.ok(exported.includes('data-layout-spacing="1.3"'));assert.ok(exported.includes('data-layout-base-x'));
    await page.getByRole('button',{name:'显示全图',exact:true}).click();
    const pdfDownloaded=page.waitForEvent('download');await page.getByRole('button',{name:'下载 PDF · 仅网络图',exact:true}).click();
    const pdfDownload=await pdfDownloaded;assert.equal(pdfDownload.suggestedFilename(),'literature-network.pdf');
    const pdfStream=await pdfDownload.createReadStream(),pdfBuffers=[];for await(const buffer of pdfStream)pdfBuffers.push(buffer);
    const {getDocument,OPS}=await import('pdfjs-dist/legacy/build/pdf.mjs');
    const pdfTask=getDocument({data:new Uint8Array(Buffer.concat(pdfBuffers)),useSystemFonts:true}),pdf=await pdfTask.promise;
    assert.equal(pdf.numPages,1);const pdfPage=await pdf.getPage(1),text=(await pdfPage.getTextContent()).items.map(i=>i.str).join(' ');
    assert.ok(text.includes('Alkenes'));assert.ok(text.includes('Photoredox'));assert.ok(!text.includes('Cluster'));assert.ok(!text.includes('Ochiai'));
    const operators=await pdfPage.getOperatorList();assert.ok(!operators.fnArray.includes(OPS.paintImageXObject),'PDF must retain vector content');
    assert.ok(operators.fnArray.filter(op=>op===OPS.constructPath).length>=graph.edges.length*16,'gradient edges must be converted into painted vector curves, not omitted');
    await pdfTask.destroy();assert.equal(await page.locator('dialog.network-fullscreen').evaluate(e=>e.matches(':modal')),true);
    assert.deepEqual((await state(page)).nodes.map(n=>n.p),panned.nodes.map(n=>n.p),'PDF export must not move the live graph');
    await page.getByRole('button',{name:'恢复初始布局',exact:true}).click();assert.deepEqual((await state(page)).nodes.map(n=>n.p),initial.nodes.map(n=>n.p));
    await canvas.focus();await page.keyboard.press('ArrowRight');assert.equal((await state(page)).nodes[0].p.x,initial.nodes[0].p.x+3);
    await page.locator('.network-evidence').getByText('Paper one',{exact:true}).waitFor();
    // Edges expose the shared source documents and both term excerpts.
    const midpoint=await page.evaluate(()=>document.querySelector('.literature-network-canvas')._cyreg.cy.edges().first().renderedMidpoint());box=await canvas.boundingBox();await page.mouse.click(box.x+midpoint.x,box.y+midpoint.y);
    await page.getByText('以下每篇文献都包含这两个术语，但不一定在同一段落或同一个反应中。',{exact:true}).waitFor();
    const beforeClose=await state(page);await page.keyboard.press('Escape');assert.equal(await canvas.count(),0);assert.equal(await page.getByRole('button',{name:'查看网络图 · 全屏'}).evaluate(e=>e===document.activeElement),true);
    await page.getByRole('button',{name:'查看网络图 · 全屏'}).click();await canvas.locator('canvas').first().waitFor();assert.deepEqual((await state(page)).nodes.map(n=>n.p),beforeClose.nodes.map(n=>n.p));
    await page.setViewportSize({width:390,height:850});await canvas.scrollIntoViewIfNeeded();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
    assert.ok(await page.locator('.network-fullscreen').evaluate(e=>e.scrollWidth<=e.clientWidth));
    await page.getByRole('button',{name:'退出全屏 · Esc'}).click();assert.equal(await canvas.count(),0);
    assert.deepEqual(errors,[]);
  } finally {await browser?.close();await server.close();}
});

test('regenerate inside full screen preserves the modal during pending, success and failure; retry and reopen work',{skip:process.env.RUN_NETWORK_BROWSER_TESTS!=='1',timeout:45000},async()=>{
  const server=await createServer({root:fileURLToPath(new URL('../../web',import.meta.url)),configFile:false,base:'/v2/',server:{host:'127.0.0.1',port:0}});
  await server.listen();let browser,release;
  try {
    browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));let requests=0,fail=false;
    const documents=['one','two'].map(id=>({id,title:id,parsed:true,hasAbstract:true,sources:[{id,documentId:id,text:'Alkenes photoredox catalysis',kind:'abstract',pages:[1]}]}));
    await page.route('**/api/projects/P/literature-network',async route=>{
      requests++;if(requests>1)await new Promise(resolve=>{release=resolve;});
      if(fail)return route.fulfill({status:503,json:{error:'Temporary test failure'}});
      const graph={...buildLiteratureNetwork(documents,route.request().postDataJSON()),projectId:'P',generatedAt:new Date().toISOString()};
      return route.fulfill({json:{graph,svg:renderLiteratureNetworkSvg(graph),nodesCsv:networkCsv(graph,'nodes'),edgesCsv:networkCsv(graph,'edges')}});
    });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/literature-network.html`);
    await page.getByText('文献主题网络 · 论文图导出',{exact:true}).click();await page.getByRole('button',{name:'生成／更新网络图',exact:true}).click();
    await page.getByRole('button',{name:'查看网络图 · 全屏'}).click();
    const modal=page.locator('dialog.network-fullscreen'),canvas=page.locator('.literature-network-canvas');await canvas.locator('canvas').first().waitFor();
    await modal.evaluate(e=>{e.dataset.originalModal='true';});
    for(const outcome of ['success','failure','retry']){
      fail=outcome==='failure';release=undefined;
      await page.getByLabel('文本范围',{exact:true}).selectOption(outcome==='success'?'body':'title-abstract');
      await page.getByRole('button',{name:'生成／更新网络图',exact:true}).click();
      await page.getByRole('status').waitFor();
      assert.equal(await modal.evaluate(e=>e.open&&e.matches(':modal')&&e.dataset.originalModal==='true'),true);
      assert.ok((await state(page)).nodes.length>0);
      while(!release)await new Promise(r=>setTimeout(r,10));release();
      if(fail)await page.getByRole('alert').waitFor();
      await page.getByRole('button',{name:'生成／更新网络图',exact:true}).waitFor();
      assert.equal(await modal.evaluate(e=>e.open&&e.matches(':modal')&&e.dataset.originalModal==='true'),true);
      assert.ok((await state(page)).nodes.length>0);
    }
    await page.keyboard.press('Escape');assert.equal(await modal.count(),0);
    await page.getByRole('button',{name:'查看网络图 · 全屏'}).click();await canvas.locator('canvas').first().waitFor();
    assert.equal(await modal.evaluate(e=>e.matches(':modal')),true);
    // Closing while a request is pending must not reopen the viewer on completion.
    release=undefined;await page.getByRole('button',{name:'生成／更新网络图',exact:true}).click();await page.getByRole('status').waitFor();
    await page.getByRole('button',{name:'退出全屏 · Esc'}).click();
    while(!release)await new Promise(r=>setTimeout(r,10));release();
    await page.getByRole('button',{name:'生成／更新网络图',exact:true}).waitFor();assert.equal(await modal.count(),0);
    await page.getByRole('button',{name:'查看网络图 · 全屏'}).click();await canvas.locator('canvas').first().waitFor();assert.equal(await modal.evaluate(e=>e.matches(':modal')),true);
    assert.deepEqual(errors,[]);
  }finally{release?.();await browser?.close();await server.close();}
});
