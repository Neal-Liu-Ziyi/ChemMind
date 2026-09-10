import test from 'node:test';
import assert from 'node:assert/strict';
import {chunkDenseProfile,chunkEmbeddingInput} from '../src/services/chunk-dense-policy.mjs';
import {runChunkIndexTick,rankProjectChunks,chunkDenseAdapter} from '../src/services/chunk-dense-service.mjs';
import {retrieveProjectEvidenceChunks,denseTopicSelection} from '../src/services/chunk-retrieval-service.mjs';
const config={enabled:true,model:'qwen3-embedding:test',dimensions:2,batchSize:1};
const rows=[0,1].map(i=>({id:`C${i}`,document_id:`D${i}`,chunk_set_id:'set',title:'Catalyst study',eligible:true,kind:'paragraph',retrieval_text:`Experimental observations of catalyst ${i} during reaction.`,section_path:['Results'],source_objects:{locators:[{pageNumber:2}]}}));
const profile=chunkDenseProfile(config,'a'.repeat(64));
test('local embedding transport refuses redirects',async()=>{const original=globalThis.fetch;try{globalThis.fetch=async(url,options)=>{assert.equal(options.redirect,'error');return {};};await chunkDenseAdapter({...config,baseUrl:'http://127.0.0.1:11434'}).fetchImplementation('http://127.0.0.1:11434/api/tags',{method:'GET'});}finally{globalThis.fetch=original;}});
test('chunk index resumes stored batches after a failure and never truncates oversized sources',async()=>{
 const saved=[],buildRows=[...rows];let calls=0,finished,fail=true;
 const deps={settings:()=>config,claim:async()=>({project_id:'P',lease_token:'lease'}),rows:async()=>buildRows,vectors:async()=>saved,progress:async()=>{},save:async(job,p,batch,v)=>saved.push({chunk_id:batch[0].row.id,input_hash:batch[0].input.hash,vector:v[0]}),finish:async(job,state)=>finished=state,adapter:{inspectModel:async()=>({digest:profile.modelDigest}),embed:async()=>{calls++;if(calls===2&&fail)throw Object.assign(new Error('Unavailable'),{code:'EMBEDDING_PROVIDER_REQUEST_FAILED'});return {vectors:[[1,0]]};}}};
 await runChunkIndexTick(deps);assert.equal(saved.length,1);assert.equal(finished.state,'failed');fail=false;await runChunkIndexTick(deps);assert.equal(saved.length,2);assert.equal(calls,3);assert.equal(finished.state,'ready');await runChunkIndexTick(deps);assert.equal(calls,3);
 buildRows.push({...rows[0],id:'C-new'});await runChunkIndexTick(deps);assert.equal(calls,4);assert.equal(saved.length,3);
 assert.equal(chunkEmbeddingInput({...rows[0],retrieval_text:'x'.repeat(13000)},profile),null);
});
test('query uses matching profile, excludes changed chunks and rechecks lifecycle after embedding',async()=>{
 let reads=0,queryText;
 const result=await rankProjectChunks('P',{queryText:'lost activity',documentIds:['D0']},{settings:()=>config,rows:async(p,scope)=>{assert.deepEqual(scope.documentIds,['D0']);return ++reads===1?rows:[rows[0]];},vectors:async()=>rows.map((r,i)=>({chunk_id:r.id,input_hash:chunkEmbeddingInput(r,profile).hash,vector:i?[0,1]:[1,0]})),adapter:{inspectModel:async()=>({digest:profile.modelDigest}),embed:async({inputs})=>{queryText=inputs[0];return {vectors:[[1,0]],promptEvalCount:8};}}});
 assert.match(queryText,/Instruct:/);assert.deepEqual(result.rows.map(r=>r.id),['C0']);assert.equal(result.rows[0].vector,undefined);assert.equal(result.trace.channel,'chunk-dense');
 await assert.rejects(rankProjectChunks('P',{queryText:'q'},{settings:()=>config,rows:async()=>rows,vectors:async()=>[{chunk_id:'C0',input_hash:'old',vector:[1,0]}],adapter:{inspectModel:async()=>({digest:profile.modelDigest})}}),{code:'CHUNK_DENSE_NOT_READY'});
});
test('unavailable vectors fall back without losing lexical evidence; cancellation propagates',async()=>{
 const lexical={rows,documents:[]};const result=await retrieveProjectEvidenceChunks('P',{queries:['findings'],documentIds:['D0'],includeDiagnostics:true},{currentRows:async()=>rows,lexical:async()=>lexical,dense:async()=>{throw Object.assign(new Error('Offline'),{code:'EMBEDDING_PROVIDER_REQUEST_FAILED'});}});
 assert.equal(result.rows.length,1);assert.equal(result.retrievalTrace.used,false);assert.equal(result.retrievalTrace.fallbackReason,'EMBEDDING_PROVIDER_REQUEST_FAILED');
 const controller=new AbortController();controller.abort();await assert.rejects(retrieveProjectEvidenceChunks('P',{queries:['findings'],signal:controller.signal},{lexical:async()=>lexical,dense:async()=>{throw controller.signal.reason;}}));
});
test('semantic topic additions retain exact source text and keep the leading keyword hit',()=>{
 const cards=rows.map(r=>({documentId:r.document_id,title:r.title,setId:'set',excerpts:[{chunkId:r.id,pages:[2],text:r.retrieval_text}]}));
 const lexical={sources:[{id:'S1',documentId:'D0',chunkId:'C0',setId:'set',title:'Exact match',pages:[2],text:rows[0].retrieval_text}],candidates:1};
 const result=denseTopicSelection(cards,{rows:[{...rows[1],chunk_set_id:'set',denseScore:.8}],trace:{channel:'chunk-dense'}},lexical);
 assert.deepEqual(result.sources.map(s=>s.documentId),['D0','D1']);assert.equal(result.sources[1].text,rows[1].retrieval_text);
});
