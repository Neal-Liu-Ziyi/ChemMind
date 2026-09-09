import test from 'node:test';
import assert from 'node:assert/strict';
import {acquisitionLinks,acquisitionKey,acquisitionCsv,validateAcquiredPdf} from '../src/services/literature-acquisition-policy.mjs';
import {authorizeBrowserUrl,acquireWithBrowser} from '../src/adapters/browser-literature-acquisition.mjs';
import {acquisitionPdf} from '../../../tests/helpers/acquisition-pdf.mjs';

const paper={title:'Public catalyst comparison study',doi:'10.1234/test-paper',landingUrl:'https://papers.example/article'};
test('acquisition identity and links retain public versions without permitting unsafe schemes',()=>{
  assert.equal(acquisitionKey({...paper,doi:'https://doi.org/10.1234/TEST-PAPER'}),acquisitionKey(paper));
  const links=acquisitionLinks({...paper,fullTextUrl:'javascript:alert(1)',access:{pdfUrl:'https://papers.example/file.pdf',locations:[{pdfUrl:'https://papers.example/file.pdf'},{bestUrl:'https://repository.example/article'},{pdfUrl:'https://user:pass@papers.example/private.pdf'}]}});
  assert.equal(links.filter(url=>url.endsWith('file.pdf')).length,1);
  assert.ok(links.includes('https://repository.example/article'));
  assert.ok(!links.some(url=>/javascript:|user:pass/.test(url)));
});
test('manual CSV is a usable list and neutralizes spreadsheet formulas',()=>{
  const csv=acquisitionCsv([{state:'manual-needed',reason:'access-denied',candidate:{...paper,title:'=HYPERLINK("evil")'},links:['https://papers.example/file.pdf']}]);
  assert.match(csv,/"'=HYPERLINK/);assert.match(csv,/scholar.google.com/);assert.match(csv,/file.pdf/);
});
test('PDF validation checks identity and rejects HTML even with manual confirmation',async()=>{
  const bytes=acquisitionPdf();await validateAcquiredPdf(bytes,paper);
  await assert.rejects(validateAcquiredPdf(bytes,{title:'A completely different research article',doi:'10.1234/other'}),{code:'PAPER_IDENTITY_UNCONFIRMED'});
  await validateAcquiredPdf(bytes,{title:'Scanned metadata cannot be verified'}, {confirmed:true});
  await assert.rejects(validateAcquiredPdf(Buffer.from('<html>Sign in</html>'),paper,{confirmed:true}),/PDF/);
});
test('browser egress denies local and credential-bearing URLs',async()=>{
  for(const url of ['http://example.org/','https://127.0.0.1/private','https://localhost/private','file:///etc/passwd','https://user:password@example.org/'])await assert.rejects(authorizeBrowserUrl(url));
});
test('real isolated browser follows full-text link and receives a verified PDF', {skip:process.env.RUN_BROWSER_ACQUISITION_TESTS!=='1'},async()=>{
  const {chromium}=await import('playwright');const visited=[];
  const launch=async()=>{
    const browser=await chromium.launch({headless:true,...(process.platform==='darwin'?{channel:'chrome'}:{})});
    const newContext=browser.newContext.bind(browser);
    browser.newContext=async options=>{
      const context=await newContext(options);
      await context.route('**/*',route=>{
        const url=route.request().url();visited.push(url);
        return route.fulfill(url.endsWith('/file.pdf')?{status:200,contentType:'application/pdf',headers:{'content-disposition':'attachment; filename="paper.pdf"'},body:acquisitionPdf()}:{status:200,contentType:'text/html',body:'<html><body><h1>Public article</h1><a href="/file.pdf">Download PDF</a></body></html>'});
      });return context;
    };return browser;
  };
  const result=await acquireWithBrowser(paper,{launch,authorize:async()=>{}});
  assert.equal(result.reason,'browser-downloaded');assert.ok(result.bytes?.length);assert.ok(visited.includes('https://papers.example/file.pdf'));
});
