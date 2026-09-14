import test from 'node:test';
import {retainedSourceTextTokens} from '../src/services/evidence-context-policy.mjs';
import {tokenSize} from '../src/services/literature-analysis-policy.mjs';
import assert from 'node:assert/strict';
test('generated table positions require matching cell metadata and remain disclosed as context',()=>{
 const label='[row 1, column 2]',text=`${label}\n\n95`,r={text,segments:[{role:'table-position',startUtf16:0,endUtf16:label.length},{role:'content',startUtf16:label.length+2,endUtf16:text.length,member:{cellId:'CELL',row:0,column:1,exactText:'95',locators:[{pageNumber:2}]}}]};
 const result=quoteSourceLocations(r,text);assert.equal(result.length,1);assert.deepEqual(result[0].pages,[2]);assert.equal(result[0].generatedContext[0].text,label);
 assert.deepEqual(quoteSourceLocations(r,label),[],'A structural label alone is not original evidence');
 const wrong=structuredClone(r);wrong.segments[1].member.column=0;assert.deepEqual(quoteSourceLocations(wrong,text),[]);
 const injected=structuredClone(r);injected.text=injected.text.replace('column','yield!');assert.deepEqual(quoteSourceLocations(injected,injected.text),[]);
});
test('source-token counts deduplicate primary/unit copies while retaining different documents',()=>{
 const text='The reported calibration used the same sample.',source={documentId:'D1',setId:'S1',chunkId:'C1',text,evidenceUnits:[{chunkId:'C1',text},{chunkId:'C1',text}]};
 assert.equal(retainedSourceTextTokens([source,source]),tokenSize(text));
 assert.equal(retainedSourceTextTokens([source,{...source,documentId:'D2',setId:'S2'}]),2*tokenSize(text));
 assert.equal(retainedSourceTextTokens([{id:'metadata-only'}]),0);
});
import {fuseChunkChannels,hybridCardSelection,entityChunkCandidates} from '../src/services/hybrid-chunk-policy.mjs';
import {rankChunkVectors} from '../src/services/chunk-dense-policy.mjs';
import {sourcePages,queryCoverage,pagesForSourceText,quoteSourceLocations} from '../src/services/evidence-context-policy.mjs';
import {researchProposalSources} from '../src/repositories/research-proposal-repository.mjs';
import {validateCardMatches,buildKnowledgeCard} from '../src/services/paper-query-policy.mjs';
import {assertCurrentHybridSources} from '../src/services/hybrid-chunk-service.mjs';
const row=(id,doc,ordinal,text,extra={})=>({id,document_id:doc,title:doc,chunk_set_id:`set-${doc}`,extraction_id:`ext-${doc}`,kind:'paragraph',ordinal,eligible:true,retrieval_text:text,section_path:['Results'],source_objects:{locators:[{pageNumber:2,bbox:[.1,.1+ordinal*.02,.8,.11+ordinal*.02]}]},...extra});
test('hybrid context preserves additional keyword windows only from current scoped source rows',()=>{
 const primary=row('A','D',0,'Catalyst centrifugation was discussed.'),method=row('B','D',9,'The catalyst was centrifuged and reused.',{source_objects:{locators:[{pageNumber:3}]}}),foreign=row('X','OTHER',5,'Foreign method.'),stale=row('OLD','D',7,'Stale method.',{chunk_set_id:'old-set'}),denied=row('NO','D',8,'Denied method.',{eligible:false});
 const keyword={documentId:'D',setId:'set-D',chunkId:'A',text:primary.retrieval_text,evidenceUnits:[{chunkId:'B',text:method.retrieval_text,pages:[99]},{chunkId:'X',text:foreign.retrieval_text},{chunkId:'OLD',text:stale.retrieval_text},{chunkId:'NO',text:denied.retrieval_text},{chunkId:'B',text:'Invented text'}]};
 const result=hybridCardSelection([primary],5500,[keyword],{terms:['catalyst','centrifugation'],contextRows:[primary,method,foreign,stale,denied]});
 assert.deepEqual(result.sources[0].evidenceUnits.map(u=>u.chunkId),['A','B']);assert.deepEqual(result.sources[0].evidenceUnits[1].pages,[3]);assert.equal(result.sources[0].evidenceUnits[1].text,method.retrieval_text);
 assert.equal(hybridCardSelection([primary],5500,[keyword],{terms:['catalyst'],contextRows:[primary,method],maxUnits:1}).sources[0].evidenceUnits.length,1);
 const selectedElsewhere=row('SELECTED','D',20,'A separate catalyst discussion.');const fromContext=hybridCardSelection([selectedElsewhere],5500,[keyword],{terms:['catalyst'],contextRows:[primary,method,selectedElsewhere]});assert.ok(fromContext.sources[0].evidenceUnits.some(u=>u.chunkId==='B'));
});
test('equal scores keep document and source order when chunk IDs and input order change',()=>{
 const original=[row('z','B',2,'Benzoic acid and ethanol were studied.'),row('a','A',1,'Benzoic acid and ethanol were studied.')];
 const renamed=original.map((r,i)=>({...r,id:`new-${1-i}`,chunk_set_id:'new-'+r.document_id})).reverse();
 const fuse=rs=>fuseChunkChannels(rs,{keyword:{rows:rs.map(r=>({...r,rank:1}))},entity:{rows:rs.map(r=>({...r,entityScore:1}))}}).rows.map(r=>r.document_id);
 assert.deepEqual(fuse(original),['A','B']);assert.deepEqual(fuse(renamed),['A','B']);
 assert.deepEqual(entityChunkCandidates(renamed,'benzoic acid ethanol').rows.map(r=>r.document_id),['A','B']);
 assert.deepEqual(rankChunkVectors(renamed.map(r=>({...r,vector:[1,0]})),[1,0],2,2).map(r=>r.document_id),['A','B']);
});
test('query phrase coverage prioritizes the requested method, not separate incidental words',()=>{
 const rs=[row('C1','D1',0,'External diffusion was measured separately from calibration.',{hybridRank:1}),row('C2','D2',0,'The method used external calibration for quantification.',{hybridRank:2})];
 const selected=hybridCardSelection(rs,5500,[],{terms:['external calibration']});
 assert.equal(selected.sources[0].documentId,'D2');assert.equal(selected.diagnostics.modelReranker,false);
 assert.equal(queryCoverage('Calibration was done.', ['ration']),0);
});
test('context includes nearby table headers and contrary evidence with separate source identities',async()=>{
 const primary=row('C1','D',1,'Catalyst reuse preserved activity.',{hybridRank:1});
 const table=row('C2','D',2,'Cycle | Isolated yield (%)\n1 | 95\n2 | 82\nFootnote: isolated yield.',{kind:'table',context_members:[{locators:[{pageNumber:1}],exactText:'Footnote: isolated yield.'}]});
 const contrary=row('C3','D',5,'However, catalyst reuse decreased activity with water.',{hybridRank:2});
 const other=row('C4','OTHER',2,'Private data must not enter context.'),stale={...table,id:'OLD',chunk_set_id:'stale'},excluded={...table,id:'EXCLUDED',eligible:false};
 const selected=hybridCardSelection([primary,contrary],5500,[],{terms:['catalyst reuse'],contextRows:[primary,table,contrary,other,stale,excluded]});
 const s=selected.sources[0];assert.deepEqual(s.evidenceUnits.map(u=>u.chunkId),['C1','C3','C2']);assert.deepEqual(s.evidenceUnits[2].pages,[1,2]);assert.match(s.evidenceUnits[2].text,/Footnote: isolated yield/);
 await assertCurrentHybridSources('P',selected.sources,async()=>[primary,table,contrary]);
 const match=validateCardMatches({matches:[{sourceId:'S1',status:'confirmed',quote:'Footnote: isolated yield.',explanation:'Table qualifier'}]},selected.sources)[0];
 assert.equal(match.source.chunkId,'C2');assert.deepEqual(match.source.pages,[1,2]);
 const fabricated=validateCardMatches({matches:[{sourceId:'S1',status:'confirmed',quote:'preserved activity. However,',explanation:'Joined across sources'}]},selected.sources)[0];assert.equal(fabricated.status,'needs-review');
});
test('context budget is bounded and oversized atomic tables are not cut',()=>{
 const primary=row('C1','D',1,'The catalyst was reused.',{hybridRank:1}),huge=row('C2','D',2,'Long table cell '.repeat(5000),{kind:'table'});
 const selected=hybridCardSelection([primary],600,[],{contextRows:[primary,huge]});
 assert.equal(selected.sources[0].evidenceUnits.length,1);assert.ok(selected.diagnostics.selectedSourceTokens<=600);
 assert.equal(hybridCardSelection([huge],600).sources.length,0);
});
test('knowledge cards retain numeric source order and every member or header page',()=>{
 const r=row('C', 'D',12,'The catalyst was tested.',{members:[{locators:[{pageNumber:3}]}],context_members:[{locators:[{pageNumber:1}]}]});
 const card=buildKnowledgeCard({id:'D',title:'Paper'},'E','S',[r]);assert.equal(card.version,'source-card-v3');assert.equal(card.excerpts[0].ordinal,12);assert.deepEqual(card.excerpts[0].pages,[1,2,3]);assert.deepEqual(sourcePages(r),[1,2,3]);
});
test('exact quotes on the second page of a merged chunk resolve to that page',()=>{
 const first='The first page describes preparation.',last='The catalyst was reused without loss.',text=first+'\n\n'+last;
 const r=row('C','D',0,text,{segments:[{startUtf16:0,endUtf16:first.length,member:{locators:[{pageNumber:2}]}},{startUtf16:first.length+2,endUtf16:text.length,member:{locators:[{pageNumber:3}]}}]});
 assert.deepEqual(pagesForSourceText(r,last),[3]);assert.deepEqual(pagesForSourceText(r,text),[2,3]);
});
test('formal source references reject wrong envelope pages and preserve distinct repeated quote locations',async()=>{
 const prefix='Preparation note.',quote='The catalyst was reused.',text=prefix+'\n'+quote+'\n'+quote,first=prefix.length+1,second=first+quote.length+1;
 const c=row('C','D',0,text,{source_objects:{locators:[{pageNumber:2},{pageNumber:3},{pageNumber:4}]},segments:[{startUtf16:0,endUtf16:prefix.length,member:{locators:[{pageNumber:2}]}},{startUtf16:first,endUtf16:first+quote.length,member:{locators:[{pageNumber:3}]}},{startUtf16:second,endUtf16:text.length,member:{locators:[{pageNumber:4}]}}]});
 assert.deepEqual(quoteSourceLocations(c,quote).map(m=>m.pages),[[3],[4]]);
 const client={query:async sql=>({rows:sql.startsWith('SELECT p.status')?[{status:'active',mode:'private',program_status:'active'}]:[c]})},cache=new Map([['document:P:D',{available:true,sha256:'fixture-hash'}]]);
 const check=(pages,quoted=quote)=>researchProposalSources(client,'P','J',{hypotheses:[{evidence:[{sourceId:'S1',documentId:'D',chunkId:'C',setId:'set-D',quote:quoted,pages,title:'Fixture paper'}]}]},{cache});
 assert.equal(await check([2]),null);
 const one=await check([4]);assert.deepEqual(one[0].pages,[4]);assert.match(one[0].url,/#page=4$/);
 assert.deepEqual((await check([2,3,4]))[0].pages,[3,4],'Multiple valid occurrences are retained, not assigned arbitrarily to one page');
 const spanning=quote+'\n'+quote;assert.equal(await check([3],spanning),null);assert.deepEqual((await check([3,4],spanning))[0].pages,[3,4]);
 assert.deepEqual((await check([2,3,4],prefix))[0].pages,[2]);
});
test('page-level citations locate the quote and cannot splice nonadjacent PDF pages',async()=>{
 const rows=[{page_number:2,text_content:'Preparation note.',extraction_source:'pdfjs-text-layer'},{page_number:3,text_content:'The catalyst was reused.',extraction_source:'paddleocr-approved',ocr_run_id:'OCR-1',ocr_decision_id:'DEC-1'}],cache=new Map([['document:P:D',{available:true,sha256:'fixture-hash'}]]);
 const client={query:async(sql,args)=>({rows:rows.filter(r=>args[2].includes(r.page_number))})};
 const check=(pages,quote,extra={})=>researchProposalSources(client,'P','J',{hypotheses:[{evidence:[{sourceId:'S1',documentId:'D',quote,pages,title:'Page fixture',...extra}]}]},{cache});
 const located=await check([2,3],'The catalyst was reused.');assert.deepEqual(located[0].pages,[3]);assert.match(located[0].url,/#page=3$/);
 assert.equal(await check([3],'The catalyst was reused.',{ocrRunId:'wrong-run'}),null);assert.ok(await check([3],'The catalyst was reused.',{extractionSource:'paddleocr-approved',ocrRunId:'OCR-1',ocrDecisionId:'DEC-1'}));
 rows.splice(0,rows.length,{page_number:2,text_content:'The catalyst',extraction_source:'pdfjs-text-layer'},{page_number:4,text_content:'was reused.',extraction_source:'pdfjs-text-layer'});
 assert.equal(await check([2,4],'The catalyst was reused.'),null);
 rows[1].page_number=3;assert.deepEqual((await check([2,3],'The catalyst was reused.'))[0].pages,[2,3]);
});
