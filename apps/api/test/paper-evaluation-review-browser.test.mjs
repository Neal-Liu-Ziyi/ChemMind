import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {buildPaperReviewHtml} from '../src/services/paper-evaluation-review.mjs';
import {corpusFingerprint} from '../src/services/paper-retrieval-evaluation.mjs';
import {assertReviewedCorpus,sealEvaluationSuite} from '../src/services/paper-evaluation-suite.mjs';
test('offline annotation page validates quotes, preserves drafts and exports a reviewable frozen suite',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const cards=[{documentId:'D',title:'Study </script> title',setId:'set',excerpts:[{chunkId:'C',pages:[2],text:'Catalyst deactivation was measured.'}]}];
 const suite={version:'test',corpusFingerprint:corpusFingerprint(cards),cases:[{id:'case',groupId:'group',question:'Which paper discusses deactivation?',mode:'topic',terms:['deactivation'],split:'held-out',reviewStatus:'proposed',judgmentCoverage:'partial',annotations:[]}]};
 const directory=await mkdtemp(path.join(os.tmpdir(),'paper-review-ui-'));let browser;
 try{const file=path.join(directory,'review.html');await writeFile(file,buildPaperReviewHtml({suite,cards,projectId:'P'}));browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(pathToFileURL(file).href);
 await page.locator('#relevance').selectOption('relevant');await page.locator('#page').fill('3');await page.locator('#quote').fill(cards[0].excerpts[0].text);await page.locator('#rationale').fill('This passage discusses the query topic.');await page.locator('#reviewer').fill('Software fixture reviewer');await page.locator('#approve').click();assert.match(await page.locator('#status').textContent(),/请补齐/);
 await page.locator('#page').fill('2');await page.locator('#approve').click();assert.match(await page.locator('#split').textContent(),/已复核/);
 await page.reload();assert.equal(await page.locator('#page').inputValue(),'2');assert.match(await page.locator('#split').textContent(),/已复核/);
 const pending=page.waitForEvent('download');await page.locator('#export').click();const download=await pending;const reviewed=JSON.parse(await readFile(await download.path(),'utf8'));assertReviewedCorpus(reviewed,cards,corpusFingerprint(cards));assert.ok(sealEvaluationSuite(reviewed).seal.hash);
 await page.setViewportSize({width:390,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);await page.screenshot({path:'/tmp/auto-r-paper-review.png',fullPage:true});
 }finally{await browser?.close();await rm(directory,{recursive:true,force:true});}
});
