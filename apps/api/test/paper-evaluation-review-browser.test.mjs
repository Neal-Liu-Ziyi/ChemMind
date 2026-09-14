import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {buildPaperReviewHtml} from '../src/services/paper-evaluation-review.mjs';
import {corpusFingerprint} from '../src/services/paper-retrieval-evaluation.mjs';
import {assertReviewedCorpus,sealEvaluationSuite,validateEvaluationSuite} from '../src/services/paper-evaluation-suite.mjs';
import {freezeKnownPaperRegression} from '../src/services/paper-regression-suite.mjs';
test('offline annotation page validates quotes, preserves drafts and exports a reviewable frozen suite',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const quote='Catalyst deactivation was measured.';
 const cards=[{documentId:'D',title:'Study </script> title',setId:'set',excerpts:[{chunkId:'C',pages:[2,3],text:quote+' Unrelated next page.',segments:[{startUtf16:0,endUtf16:quote.length,member:{locators:[{pageNumber:2}]}},{startUtf16:quote.length,endUtf16:quote.length+21,member:{locators:[{pageNumber:3}]}}]}]}];
 const suite={version:'test',corpusFingerprint:corpusFingerprint(cards),cases:[{id:'case',groupId:'group',question:'Which paper discusses deactivation?',mode:'topic',terms:['deactivation'],split:'held-out',reviewStatus:'proposed',judgmentCoverage:'partial',annotations:[]}]};
 const directory=await mkdtemp(path.join(os.tmpdir(),'paper-review-ui-'));let browser;
 try{const file=path.join(directory,'review.html');await writeFile(file,buildPaperReviewHtml({suite,cards,projectId:'P'}));browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(pathToFileURL(file).href);
 await page.locator('#relevance').selectOption('relevant');await page.locator('#page').fill('3');await page.locator('#quote').fill(quote);await page.locator('#rationale').fill('This passage discusses the query topic.');await page.locator('#reviewer').fill('Software fixture reviewer');await page.locator('#approve').click();assert.match(await page.locator('#status').textContent(),/请补齐/);
 await page.locator('#page').fill('2');await page.locator('#approve').click();assert.match(await page.locator('#split').textContent(),/已复核/);
 await page.reload();assert.equal(await page.locator('#page').inputValue(),'2');assert.match(await page.locator('#split').textContent(),/已复核/);
 const pending=page.waitForEvent('download');await page.locator('#export').click();const download=await pending;const reviewed=JSON.parse(await readFile(await download.path(),'utf8'));assertReviewedCorpus(reviewed,cards,corpusFingerprint(cards));assert.ok(sealEvaluationSuite(reviewed).seal.hash);
 await page.setViewportSize({width:390,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);await page.screenshot({path:'/tmp/auto-r-paper-review.png',fullPage:true});
 }finally{await browser?.close();await rm(directory,{recursive:true,force:true});}
});
test('frozen regression review exports a derived version and keeps duplicate titles separated by document ID',{skip:process.env.RUN_STRUCTURE_BROWSER_TESTS!=='1',timeout:45000},async()=>{
 const cards=[{documentId:'D1',title:'Shared title',setId:'S1',excerpts:[{chunkId:'C1',pages:[2],text:'Catalyst deactivation was measured.'}]},{documentId:'D2',title:'Shared title',setId:'S2',excerpts:[{chunkId:'C2',pages:[2],text:'This paper has no catalyst study.'}]}];
 const previous={cases:[{id:'Q',groupId:'G',question:'Which paper studies deactivation?',mode:'topic',terms:['deactivation'],split:'held-out',exposure:'evaluation-only',reviewStatus:'proposed',judgmentCoverage:'partial',annotations:[{documentId:'D1',title:'Shared title',page:2,quote:cards[0].excerpts[0].text,relevance:'relevant',rationale:'Initial source note.'}]}]};
 const suite=freezeKnownPaperRegression(previous,cards),directory=await mkdtemp(path.join(os.tmpdir(),'paper-regression-review-'));let browser;
 try{const file=path.join(directory,'review.html');await writeFile(file,buildPaperReviewHtml({suite,cards,projectId:'P'}));browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});const page=await browser.newPage();await page.goto(pathToFileURL(file).href);
  assert.equal(await page.locator('#new-split').inputValue(),'development');assert.equal(await page.locator('#new-split option[value="held-out"]').evaluate(option=>option.disabled),true);
  await page.locator('#rationale').fill('Rechecked the first source.');await page.locator('#doc').selectOption('1');assert.equal(await page.locator('#relevance').inputValue(),'');
  await page.locator('#relevance').selectOption('irrelevant');await page.locator('#page').fill('2');await page.locator('#quote').fill(cards[1].excerpts[0].text);await page.locator('#rationale').fill('The second document addresses another topic.');await page.locator('#reviewer').fill('Software fixture reviewer');await page.locator('#approve').click();assert.match(await page.locator('#split').textContent(),/已复核/);
  await page.reload();const pending=page.waitForEvent('download');await page.locator('#export').click();const fileDownload=await pending,reviewed=JSON.parse(await readFile(await fileDownload.path(),'utf8'));
  assert.equal(reviewed.regressionSnapshot,undefined);assert.equal(reviewed.reviewDraftOf.freezeHash,suite.regressionSnapshot.hash);assert.equal(reviewed.cases[0].split,'development');assert.equal(reviewed.cases[0].annotations.find(a=>a.documentId==='D1').relevance,'relevant');assert.equal(reviewed.cases[0].annotations.find(a=>a.documentId==='D2').relevance,'irrelevant');
  assertReviewedCorpus(reviewed,cards,corpusFingerprint(cards));validateEvaluationSuite(sealEvaluationSuite(reviewed));reviewed.cases[0].split='held-out';reviewed.cases[0].exposure='evaluation-only';assert.throws(()=>validateEvaluationSuite(reviewed),/lineage/);
 }finally{await browser?.close();await rm(directory,{recursive:true,force:true});}
});
