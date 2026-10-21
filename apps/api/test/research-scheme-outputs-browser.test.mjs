import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {harness} from './fixtures/research-scheme-fixtures.mjs';
import {executeResearchScheme} from '../src/services/research-scheme-service.mjs';
import {schemeReport, schemeReportHtml} from '../src/services/research-scheme-report.mjs';
import {formatProjectResearchReport} from '../src/services/project-research-report.mjs';
import {researchSchemeWorkbook} from '../src/services/research-scheme-workbook.mjs';

test('project outputs expose saved schemes outside the originating chat, exports, empty/error states and readable brief actions',
  {skip: process.env.RUN_STRUCTURE_BROWSER_TESTS !== '1', timeout: 60000}, async () => {
  const h = harness(), result = await executeResearchScheme(h.task, h.deps);
  const run = {...h.task, projectId: 'fixture', result, status: 'completed', stage: 'complete', scopeCurrent: true, sourceWarnings: [],
    history: [{id: h.task.id, version: 1, status: 'completed'}], budget: {calls: 6, tokens: 1200, maxCalls: 16, maxTokens: 160000}};
  const workbook=await researchSchemeWorkbook(run);
  let summary = {id: run.id, version: 1, status: 'completed', scopeCurrent: true, summary: result.summary};
  let fail = false, canStart = true;
  const server = await createServer({root: fileURLToPath(new URL('../../web', import.meta.url)), configFile: false, base: '/v2/', server: {host: '127.0.0.1', port: 0}});
  let browser;
  try {
    await server.listen();
    browser = await chromium.launch({headless: true, ...(process.platform === 'darwin' ? {channel: 'chrome'} : {})});
    const page = await browser.newPage({viewport: {width: 1280, height: 960}}), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/api/projects/fixture/chat/brief', route => route.fulfill({json: {version: 1, fields: {question: {value: '探索酸与醇的反应', basis: 'user-stated', sourceRefs: []}}, canStart}}));
    await page.route('**/api/projects/fixture/research-report?*', route => {
      assert.equal(route.request().method(), 'GET', 'Summary export must be read-only');
      return route.fulfill({json: formatProjectResearchReport({project: {name: '测试项目'}, brief: {fields: {}}, jobs: [{state: 'completed', updatedAt: '2026-10-19', message: '不应导出的中间提问', result: {kind: 'research', answer: '保留的研究结论\n\n| 条件 | 内容 |\n| --- | --- |\n| 溶剂 | 乙醇 |\n\n<script>window.BAD_EXPORT=true</script>', citations: [], reactionCandidates: [{title: '已保存结构', reactants: [], product: {name: '乙醇', smiles: 'CCO', svg: '<svg xmlns="http://www.w3.org/2000/svg"><text>CCO</text></svg>'}}]}}]})});
    });
    await page.route('**/api/projects/fixture/research-schemes**', route => {
      const path = new URL(route.request().url()).pathname;
      assert.equal(route.request().method(), 'GET', 'Viewing and exporting must not start model work');
      if (path.endsWith('/research-schemes')) return route.fulfill({status: fail ? 503 : 200, json: fail ? {error: 'unavailable'} : {scheme: summary}});
      if (path.endsWith('/report')) return route.fulfill({json: {html: schemeReportHtml(run), markdown: schemeReport(run)}});
      if (path.endsWith('/workbook')) return route.fulfill({body:workbook,contentType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
      if (path.endsWith('/feedback-options')) return route.fulfill({json: {targets: [], lessons: []}});
      return route.fulfill({json: run});
    });
    const url = `http://127.0.0.1:${server.httpServer.address().port}/v2/test-fixtures/research-functions.html`;
    const css = await readFile(new URL('../../web/src/v2/styles.css', import.meta.url), 'utf8');
    const load = async () => {await page.goto(url); await page.addStyleTag({content: css});};
    await load();
    await page.getByRole('button', {name: '项目简报', exact: true}).click();
    const start = page.getByRole('button', {name: '开始文献调研', exact: true});
    await start.waitFor();
    const colors = () => start.evaluate(e => ({color: getComputedStyle(e).color, background: getComputedStyle(e).backgroundColor}));
    assert.deepEqual(await colors(), {color: 'rgb(255, 255, 255)', background: 'rgb(8, 127, 99)'});
    await start.hover();
    assert.deepEqual(await colors(), {color: 'rgb(255, 255, 255)', background: 'rgb(5, 99, 77)'});
    await page.screenshot({path: '/tmp/autoresearch-brief-button-fixed.png'});
    await page.getByRole('button', {name: '前往下载研究汇总', exact: true}).click();
    await page.getByText('最新方案 · v1', {exact: true}).waitFor();
    assert.equal(await page.locator('.chat-turn').count(), 0, 'The scheme is accessible even with no originating chat loaded');
    await page.getByRole('button', {name: '查看研究方案', exact: true}).click();
    const dialog = page.getByRole('dialog', {name: '研究方案详情'});
    await dialog.getByText('研究方案与简报 · v1', {exact: true}).waitFor();
    for (const width of [1280, 390]) {
      await page.setViewportSize({width, height: 960});
      assert.ok(await dialog.evaluate(e => e.scrollWidth <= e.clientWidth + 1), `Dialog overflow at ${width}`);
    }
    await page.keyboard.press('Escape');
    await dialog.waitFor({state: 'detached'});
    await page.setViewportSize({width: 1280, height: 960});
    await page.screenshot({path: '/tmp/autoresearch-scheme-outputs-fixed.png'});
    for (const [label, extension, pattern] of [['导出图文简报', 'html', /data:image\/svg\+xml/], ['导出 Markdown', 'md', /假设/]]) {
      const pending = page.waitForEvent('download');
      await page.getByRole('button', {name: label, exact: true}).click();
      const file = await pending;
      assert.equal(file.suggestedFilename(), `research-scheme-v1.${extension}`);
      assert.match(await readFile(await file.path(), 'utf8'), pattern);
    }
    const excelDownload=page.waitForEvent('download');
    await page.getByRole('button',{name:'下载实验方案 Excel',exact:true}).click();
    const excel=await excelDownload;
    assert.equal(excel.suggestedFilename(),'experiment-plan-v1.xlsx');
    assert.deepEqual(await readFile(await excel.path()),workbook);
    summary = null; canStart = false;
    await load();
    await page.getByRole('button', {name: '项目简报', exact: true}).click();
    await start.waitFor(); assert.equal(await start.isDisabled(), true);
    assert.deepEqual(await colors(), {color: 'rgb(101, 117, 108)', background: 'rgb(233, 238, 235)'});
    await page.getByRole('button', {name: '研究成果', exact: true}).click();
    await page.getByText('尚无独立研究方案，仍可通过上方按钮下载已有研究内容。', {exact: true}).waitFor();
    const composer = page.locator('.research-chat-composer textarea');
    await composer.fill('保留我正在写的补充要求。');
    assert.equal(await page.getByRole('button', {name: '生成研究方案', exact: true}).count(), 0);
    for (const [label, extension] of [['下载研究汇总（图文）', 'html'], ['下载 Markdown', 'md']]) {
      const pending = page.waitForEvent('download');
      await page.getByRole('button', {name: label, exact: true}).click();
      const file = await pending, content = await readFile(await file.path(), 'utf8');
      assert.equal(file.suggestedFilename(), `测试项目-research-summary.${extension}`);
      assert.match(content, /保留的研究结论/);assert.ok(!content.includes('不应导出的中间提问'));
      if (extension === 'html') {
        assert.match(content, /<table>/);assert.match(content, /data:image\/svg\+xml/);assert.ok(!content.includes('<script>'));
        const preview = await browser.newPage({viewport: {width: 1000, height: 1000}});
        await preview.setContent(content);assert.equal(await preview.locator('table').count(), 1);
        await preview.screenshot({path: '/tmp/autoresearch-research-summary-file.png'});await preview.close();
      }
    }
    assert.equal(await composer.inputValue(), '保留我正在写的补充要求。');
    assert.equal(await page.evaluate(() => sessionStorage.getItem('function-request')), null, 'Downloading must not submit a chat or start new research');
    await page.screenshot({path: '/tmp/autoresearch-summary-download-panel.png'});
    fail = true;
    await page.getByRole('button', {name: '研究成果', exact: true}).click();
    await page.getByRole('button', {name: '研究成果', exact: true}).click();
    await page.getByText('暂时无法读取已保存方案，请重试。', {exact: true}).waitFor();
    assert.equal(await page.getByText('尚无独立研究方案，仍可通过上方按钮下载已有研究内容。', {exact: true}).count(), 0, 'A load failure is not an empty project');
    fail = false;
    await page.getByRole('button', {name: '重试', exact: true}).click();
    await page.getByText('尚无独立研究方案，仍可通过上方按钮下载已有研究内容。', {exact: true}).waitFor();
    assert.deepEqual(errors, []);
  } finally {await browser?.close(); await server.close();}
});
