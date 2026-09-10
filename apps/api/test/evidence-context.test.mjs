import test from 'node:test';
import assert from 'node:assert/strict';
import {fuseChunkChannels,hybridCardSelection,entityChunkCandidates} from '../src/services/hybrid-chunk-policy.mjs';
import {rankChunkVectors} from '../src/services/chunk-dense-policy.mjs';
import {sourcePages,queryCoverage,pagesForSourceText} from '../src/services/evidence-context-policy.mjs';
import {validateCardMatches,buildKnowledgeCard} from '../src/services/paper-query-policy.mjs';
import {assertCurrentHybridSources} from '../src/services/hybrid-chunk-service.mjs';
const row=(id,doc,ordinal,text,extra={})=>({id,document_id:doc,title:doc,chunk_set_id:`set-${doc}`,extraction_id:`ext-${doc}`,kind:'paragraph',ordinal,eligible:true,retrieval_text:text,section_path:['Results'],source_objects:{locators:[{pageNumber:2,bbox:[.1,.1+ordinal*.02,.8,.11+ordinal*.02]}]},...extra});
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
