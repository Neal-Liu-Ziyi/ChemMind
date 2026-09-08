import test from 'node:test';
import assert from 'node:assert/strict';
import {ScholarlyDiscoveryAdapter,OpenAccessPdfAcquisitionAdapter,validateOpenAccessCandidate} from '../src/index.mjs';
import {mergeLiteratureAccess} from '../src/literature-access.mjs';

const title='Closed-Loop Model-Based Design of Experiments for Kinetic Model Discrimination and Parameter Estimation: Benzoic Acid Esterification on a Heterogeneous Catalyst';
const paper={title,doi:'10.1021/acs.iecr.9b04089',candidateHash:'sha256:public-test',providers:[],authors:[],access:{status:'open',source:'openalex',pdfUrl:'https://discovery.ucl.ac.uk/id/eprint/10086503/3/manuscript.pdf',license:null,version:'acceptedVersion'}};
const pdf=Buffer.from('%PDF-1.4\nFixture full text\n%%EOF');
const json=data=>new Response(JSON.stringify(data),{headers:{'content-type':'application/json'}});
const download=(options={})=>new OpenAccessPdfAcquisitionAdapter({enabled:true,allowPublicReading:true,egressAuthorizer:async()=>{},...options});

test('publicly indexed accepted manuscripts can be read without inventing a reuse licence',async()=>{
  assert.throws(()=>validateOpenAccessCandidate(paper),{code:'OPEN_ACCESS_LICENSE_REQUIRED'});
  const result=await download({fetchImplementation:async(_url,options)=>{assert.equal(options.credentials,'omit');return new Response(pdf);}}).acquire(paper,{researcherConfirmed:true});
  assert.equal(result.receipt.license,null);assert.equal(result.receipt.reuseLicenseKnown,false);
  assert.equal(result.receipt.accessBasis,'publicly-indexed-copy');assert.equal(result.receipt.version,'acceptedVersion');assert.deepEqual(result.bytes,pdf);
});
test('Scholar PDF links with unknown licence/status are eligible for a public HTTP attempt',()=>{
  const selected={...paper,access:{...paper.access,status:'unknown',source:'google-scholar'}};
  assert.equal(validateOpenAccessCandidate(selected,{allowPublicReading:true}).accessBasis,'publicly-indexed-copy');
  assert.throws(()=>validateOpenAccessCandidate({...selected,access:{...selected.access,status:'closed'}},{allowPublicReading:true}));
});
test('licence metadata stays attached to the PDF it describes when sources are merged',()=>{
  const merged=mergeLiteratureAccess(paper.access,{status:'open',source:'unpaywall',pdfUrl:'https://publisher.example/open.pdf',license:'cc-by',version:'publishedVersion'});
  assert.equal(merged.locations.find(l=>l.pdfUrl===paper.access.pdfUrl).license,null);
  assert.equal(merged.locations.find(l=>l.pdfUrl.includes('publisher')).license,'cc-by');
});
test('public acquisition follows bounded redirects and authorizes every destination',async()=>{
  const urls=[];
  const result=await download({egressAuthorizer:async request=>urls.push(request.url),fetchImplementation:async url=>url.hostname==='discovery.ucl.ac.uk'?new Response(null,{status:302,headers:{location:'https://cdn.example/manuscript.pdf'}}):new Response(pdf)}).acquire(paper,{researcherConfirmed:true});
  assert.equal(urls.length,2);assert.equal(result.receipt.redirectFollowed,true);assert.equal(result.receipt.sourceUrl,'https://cdn.example/manuscript.pdf');
});
test('a redirect cannot skip destination network authorization',async()=>{
  let requests=0;
  const adapter=download({egressAuthorizer:async request=>{if(request.url.includes('127.0.0.1'))throw new Error('private destination');},fetchImplementation:async()=>{requests++;return new Response(null,{status:302,headers:{location:'https://127.0.0.1/private.pdf'}});}});
  await assert.rejects(adapter.acquire(paper,{researcherConfirmed:true}));assert.equal(requests,1);
});
test('failed primary PDFs fall back to alternate copies without fabricating their licence',async()=>{
  const candidate={...paper,access:{...paper.access,pdfUrl:'https://publisher.example/blocked.pdf',license:'cc-by',locations:[paper.access]}};
  const result=await download({fetchImplementation:async url=>url.hostname==='publisher.example'?new Response(null,{status:403}):new Response(pdf)}).acquire(candidate,{researcherConfirmed:true});
  assert.equal(result.receipt.alternativeAttempts.length,1);assert.equal(result.receipt.license,null);assert.equal(result.receipt.sourceUrl,paper.access.pdfUrl);
});
test('repository metadata must bind the PDF to the selected DOI or title',async()=>{
  const candidate={...paper,access:{status:'open',source:'openalex',bestUrl:'https://repository.example/paper',pdfUrl:null}};
  const html=doi=>`<meta name="citation_doi" content="${doi}"><meta name="citation_title" content="${title}"><meta name="citation_pdf_url" content="/paper.pdf">`;
  let requests=0;
  const result=await download({fetchImplementation:async url=>{requests++;return url.pathname.endsWith('.pdf')?new Response(pdf):new Response(html(paper.doi));}}).acquire(candidate,{researcherConfirmed:true});
  assert.equal(requests,2);assert.equal(result.receipt.metadataResolved,true);
  requests=0;
  await assert.rejects(download({fetchImplementation:async()=>{requests++;return new Response(html('10.1000/another'));}}).acquire(candidate,{researcherConfirmed:true}),{code:'OPEN_ACCESS_SOURCE_MISMATCH'});
  assert.equal(requests,1);
});
test('oversized streaming content is stopped even without content-length',async()=>{
  await assert.rejects(download({maxPdfBytes:4,fetchImplementation:async()=>new Response(pdf)}).acquire(paper,{researcherConfirmed:true}),{code:'OPEN_ACCESS_PDF_TOO_LARGE'});
});
test('stale EPrints URLs recover through a DOI-bound canonical record and preserve manuscript version',async()=>{
  const urls=[];
  const candidate={...paper,access:{...paper.access,pdfUrl:'https://repository.example/10086503/3/old.pdf',version:'publishedVersion'}};
  const result=await download({fetchImplementation:async url=>{
    urls.push(url.pathname);
    if(url.pathname==='/10086503/3/old.pdf')return new Response(null,{status:404});
    if(url.pathname==='/id/eprint/10086503/')return new Response(`<meta name="citation_doi" content="${paper.doi}"><meta name="citation_pdf_url" content="https://repository.example/id/eprint/10086503/3/new.pdf">Accepted Version`);
    return new Response(pdf);
  }}).acquire(candidate,{researcherConfirmed:true});
  assert.deepEqual(urls,['/10086503/3/old.pdf','/id/eprint/10086503/','/id/eprint/10086503/3/new.pdf']);
  assert.equal(result.receipt.version,'acceptedVersion');assert.equal(result.receipt.metadataResolved,true);
});
test('exact DOI resolution keeps institutional alternatives with null licences',async()=>{
  const adapter=new ScholarlyDiscoveryAdapter({enabled:true,egressAuthorizer:async()=>{},fetchImplementation:async()=>json({doi:`https://doi.org/${paper.doi}`,title,language:'en',open_access:{is_oa:true},best_oa_location:{pdf_url:paper.access.pdfUrl,license:null,version:'acceptedVersion'},locations:[{is_oa:true,pdf_url:'https://repository.example/alternate.pdf',license:'cc-by',version:'submittedVersion'}]})});
  const resolved=await adapter.resolveFullText({...paper,access:{status:'unknown'}});
  assert.equal(resolved.candidateHash,paper.candidateHash);assert.equal(resolved.access.locations.length,2);
  assert.equal(resolved.access.locations.find(l=>l.pdfUrl===paper.access.pdfUrl).license,null);
});
test('canonical public EPrints files remain readable when the HTML record blocks automation',async()=>{
  const candidate={...paper,access:{...paper.access,pdfUrl:'https://repository.example/10086503/3/paper.pdf'}};
  const result=await download({fetchImplementation:async url=>url.pathname==='/10086503/3/paper.pdf'?new Response(null,{status:404}):url.pathname==='/id/eprint/10086503/'?new Response(null,{status:403}):new Response(pdf)}).acquire(candidate,{researcherConfirmed:true});
  assert.equal(result.receipt.sourceUrl,'https://repository.example/id/eprint/10086503/3/paper.pdf');
  assert.equal(result.receipt.version,null);assert.equal(result.receipt.license,null);assert.equal(result.receipt.linkRecovery,'eprints-canonical-path');
});
test('cross-provider and multi-query deduplication preserves the Scholar PDF but separates supporting information',async()=>{
  const adapter=new ScholarlyDiscoveryAdapter({enabled:true,egressAuthorizer:async()=>{},googleScholarApiKeyLoader:async()=>'fixture-key',fetchImplementation:async url=>url.hostname==='serpapi.com'?json({organic_results:[{title,link:'https://publisher.example/abstract',resources:[{file_format:'PDF',link:paper.access.pdfUrl}]}]}):json({message:{items:[{DOI:paper.doi,title:[title],language:'en'},{DOI:`${paper.doi}.s001`,title:[title],language:'en'}]}})});
  const result=await adapter.search({query:'benzoic acid ethanol',queryVariants:[{purpose:'direct-prior-art',query:'benzoic acid ethanol'},{purpose:'analog-expansion',query:'esterification heterogeneous catalyst'}],providers:['crossref','google-scholar'],maxResults:10,queryPrivacy:'public',researcherConfirmed:true});
  const main=result.candidates.find(c=>c.doi===paper.doi);
  assert.ok(main.access.locations.some(location=>location.pdfUrl===paper.access.pdfUrl));
  assert.ok(result.candidates.some(c=>c.doi===`${paper.doi}.s001`));
});
test('rate-limited hosts are not repeatedly requested while an alternate host remains usable',async()=>{
  const calls=[];
  const candidate={...paper,access:{...paper.access,locations:[{...paper.access,pdfUrl:'https://discovery.ucl.ac.uk/another.pdf'},{...paper.access,pdfUrl:'https://other.example/paper.pdf'}]}};
  const adapter=download({fetchImplementation:async url=>{calls.push(url.hostname);return url.hostname==='discovery.ucl.ac.uk'?new Response(null,{status:429,headers:{'retry-after':'60'}}):new Response(pdf);}});
  const result=await adapter.acquire(candidate,{researcherConfirmed:true});
  assert.deepEqual(calls,['discovery.ucl.ac.uk','other.example']);assert.equal(result.receipt.alternativeAttempts[0].code,'OPEN_ACCESS_RATE_LIMITED');
});
test('citation trails use actual work identifiers and retain only returned scholarly records',async()=>{
  const urls=[];
  const adapter=new ScholarlyDiscoveryAdapter({enabled:true,egressAuthorizer:async()=>{},fetchImplementation:async url=>{
    urls.push(url.toString());
    if(url.pathname.includes('/https://doi.org/'))return json({doi:`https://doi.org/${paper.doi}`,id:'https://openalex.org/W123',referenced_works:['https://openalex.org/W456','https://malicious.example/not-a-work']});
    if(url.pathname.endsWith('/W456'))return json({doi:'https://doi.org/10.1234/reference',title:'Catalyst kinetics in ethanol',language:'en'});
    assert.equal(url.searchParams.get('filter'),'cites:W123,language:en');return json({results:[{doi:'https://doi.org/10.1234/citing',title:'Later study of esterification',language:'en'}]});
  }});
  const result=await adapter.citationTrail(paper);assert.equal(urls.length,3);assert.equal(result.candidates.length,2);assert.equal(result.candidates[0].doi,'10.1234/reference');
});
