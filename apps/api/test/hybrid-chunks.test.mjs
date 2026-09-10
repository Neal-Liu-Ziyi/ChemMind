import test from 'node:test';
import assert from 'node:assert/strict';
import {fuseChunkChannels,entityChunkCandidates,hybridReactionSelection} from '../src/services/hybrid-chunk-policy.mjs';
import {retrieveHybridChunks,assertCurrentHybridSources} from '../src/services/hybrid-chunk-service.mjs';
import {localEntityPlan} from '../src/services/chemical-entity-policy.mjs';
import {explicitReactionMatch} from '../src/services/reaction-pair-policy.mjs';
const make=(id,doc,text)=>({id,document_id:doc,chunk_set_id:`set-${doc}`,extraction_id:`ext-${doc}`,eligible:true,kind:'paragraph',retrieval_text:text,source_objects:{locators:[{pageNumber:2}]},title:doc,ordinal:0});
const rows=[make('C1','D1','In this study, esterification of benzoic acid with ethanol was examined.'),make('C2','D2','Ethanol was used only as a wash for benzoic acid.'),make('C3','D3','Catalyst activity declined on reuse.')];
test('RRF merges one contribution per channel and preserves distinct source chunks and channel ranks',()=>{
 const result=fuseChunkChannels(rows,{keyword:{rows:[{...rows[0],rank:3},{...rows[0],rank:2},{...rows[2],rank:1}]},dense:{rows:[{...rows[0],denseRank:1,denseScore:.8}]},entity:{rows:[{...rows[0],entityScore:1}]}});
 assert.equal(result.rows[0].id,'C1');assert.equal(result.rows.length,2);assert.equal(result.trace.channels.keyword.duplicates,1);assert.equal(result.rows[0].fusionScore,3/61);assert.deepEqual(Object.keys(result.rows[0].retrievalRanks).sort(),['dense','entity','keyword']);
 const entity=entityChunkCandidates(rows,'benzoic acid with ethanol');assert.equal(entity.rows.length,2);assert.equal(entity.rows[0].relationStatus,undefined);
});
test('all channels share a final scope check, including fallback candidates',async()=>{
 let reads=0;const result=await retrieveHybridChunks('P',{queryText:'benzoic acid ethanol',documentIds:['D1','D2'],includeBodyFallback:true},{currentRows:async()=>++reads===1?rows:[rows[0]],keyword:async()=>({rows:[{...rows[0],rank:1},{...rows[1],rank:3},{...rows[2],rank:2}]}),dense:async()=>({rows:[{...rows[1],denseRank:1},{...rows[0],retrieval_text:'tampered',denseRank:2}]}),entity:()=>({rows:rows.map(r=>({...r,entityScore:1}))})});
 assert.deepEqual(result.rows.map(r=>r.id),['C1']);assert.equal(result.rows[0].retrieval_text,rows[0].retrieval_text);assert.equal(result.retrievalTrace.fusion.channels.dense.filtered,2);
});
test('independent channel failures and timeouts retain successful channels; cancellation propagates',async()=>{
 const dependencies={currentRows:async()=>rows,keyword:async()=>{throw new Error('Unavailable');},dense:async()=>({rows:[{...rows[2],denseRank:1}]}),entity:()=>({rows:[],reason:'no-explicit-entities'})};
 const result=await retrieveHybridChunks('P',{queryText:'loss of activity'},dependencies);assert.equal(result.rows[0].id,'C3');assert.equal(result.retrievalTrace.fusion.channels.keyword.status,'unavailable');assert.equal(result.retrievalTrace.fusion.channels.entity.status,'not-applicable');
 const timed=await retrieveHybridChunks('P',{queryText:'loss of activity'},{...dependencies,keyword:()=>new Promise(()=>{}),channelTimeoutMs:15});assert.equal(timed.retrievalTrace.fusion.channels.keyword.reason,'HYBRID_CHANNEL_TIMEOUT');
 const malformed=await retrieveHybridChunks('P',{queryText:'loss of activity'},{...dependencies,keyword:async()=>({rows:'invalid'})});assert.equal(malformed.rows[0].id,'C3');assert.equal(malformed.retrievalTrace.fusion.channels.keyword.reason,'HYBRID_CHANNEL_OUTPUT_INVALID');
 const controller=new AbortController();controller.abort(new Error('User stopped'));await assert.rejects(retrieveHybridChunks('P',{queryText:'q',signal:controller.signal},dependencies),/User stopped/);
 const duringRead=new AbortController();await assert.rejects(retrieveHybridChunks('P',{queryText:'q',signal:duringRead.signal},{...dependencies,currentRows:async()=>{duringRead.abort(new Error('Stopped during scope read'));return rows;},keyword:()=>assert.fail('No channel after cancellation'),dense:()=>assert.fail('No channel after cancellation')}),/Stopped during scope read/);
});
test('fusion rank never turns wash-role co-occurrence into a confirmed experiment',()=>{
 const cards=rows.slice(0,2).map(r=>({documentId:r.document_id,setId:r.chunk_set_id,title:r.title,excerpts:[{chunkId:r.id,text:r.retrieval_text,pages:[2],kind:'paragraph',ordinal:0,members:[],contextMembers:[]}]}));const plan=localEntityPlan('哪些论文直接研究苯甲酸与乙醇');
 const selected=hybridReactionSelection(cards,plan,{rows:[{...rows[1],hybridRank:1},{...rows[0],hybridRank:2}],allowedSets:cards.map(c=>c.setId),retrievalTrace:{}});
 assert.equal(selected.sources[0].documentId,'D2');assert.equal(explicitReactionMatch(selected.sources[0],plan),null);assert.equal(explicitReactionMatch(selected.sources[1],plan).status,'confirmed');
});
test('saved source selections are revalidated against current versions before model review',async()=>{
 const source={documentId:'D1',setId:'set-D1',chunkId:'C1',text:rows[0].retrieval_text,pages:[2]};
 await assertCurrentHybridSources('P',[source],async()=>rows);
 await assertCurrentHybridSources('P',[{...source,pages:[1,2]}],async()=>[{...rows[0],context_members:[{locators:[{pageNumber:1}]}]}]);
 await assert.rejects(assertCurrentHybridSources('P',[source],async()=>[{...rows[0],chunk_set_id:'new-version'}]),{code:'PAPER_SOURCE_CHANGED'});
 await assert.rejects(assertCurrentHybridSources('P',[{...source,pages:[]}],async()=>rows),{code:'PAPER_SOURCE_CHANGED'});
});
