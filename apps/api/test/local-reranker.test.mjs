import test from 'node:test';
import assert from 'node:assert/strict';
import {selectRerankedEvidence,validateRerankerScores} from '../src/services/reranked-evidence-service.mjs';
import {localRerankerSettings,LocalReranker} from '../src/services/local-reranker-service.mjs';
import {assertCurrentHybridSources} from '../src/services/hybrid-chunk-service.mjs';
const row=(id,doc,text,rank)=>({id,document_id:doc,title:doc,chunk_set_id:`set-${doc}`,extraction_id:`ext-${doc}`,kind:'paragraph',eligible:true,ordinal:0,retrieval_text:text,hybridRank:rank,source_objects:{locators:[{pageNumber:2}]}});
const rows=[row('A','D1','External calibration was used.',1),row('B','D2','Concentrations were determined from separate standard solutions.',2)];
const hybrid={rows,contextRows:rows};
const settings={...localRerankerSettings({}),mode:'enabled',candidateLimit:4};
const output=c=>({scores:c.map((r,i)=>({id:r.id,score:i?.9:.2})),excluded:[],inputTokens:123,model:'test',revision:'fixture'});
test('local reranker can change order without changing source contents, citations or relation status',async()=>{
 const result=await selectRerankedEvidence(hybrid,{queryText:'How was calibration done?',terms:['external calibration']},{settings,score:async(q,c)=>output(c)});
 assert.equal(result.sources[0].chunkId,'B');assert.equal(result.sources[0].text,rows[1].retrieval_text);assert.equal(result.sources[0].relationStatus,undefined);
 assert.equal(result.diagnostics.modelReranker,true);assert.equal(result.rerankTrace.applied,true);
 await assertCurrentHybridSources('P',result.sources,async()=>rows);
 await assert.rejects(assertCurrentHybridSources('P',result.sources,async()=>rows.slice(0,1)),{code:'PAPER_SOURCE_CHANGED'});
});
test('shadow results keep the baseline and missing or malformed model results fall back completely',async()=>{
 const request={queryText:'calibration',terms:['external calibration']};
 const shadow=await selectRerankedEvidence(hybrid,request,{settings:{...settings,mode:'shadow'},score:async(q,c)=>output(c),capture:true});
 assert.equal(shadow.sources[0].chunkId,'A');assert.equal(shadow.modelSelection.sources[0].chunkId,'B');assert.equal(shadow.rerankTrace.applied,false);
 for(const score of [async()=>{throw Object.assign(new Error('No model'),{code:'RERANK_TIMEOUT'});},async()=>({scores:[{id:'foreign',score:.9}],excluded:[],inputTokens:1}),async(q,c)=>({...output(c),excluded:[c[0].id]}),async(q,c)=>({...output(c),scores:[{id:c[0].id,score:NaN}]})]){
  const result=await selectRerankedEvidence(hybrid,request,{settings,score});assert.equal(result.sources[0].chunkId,'A');assert.equal(result.rerankTrace.status,'unavailable');assert.equal(result.diagnostics.modelReranker,false);
 }
});
test('disabled, empty scope, invalid config and cancellation never claim model execution',async()=>{
 const score=()=>assert.fail('Should not run');
 assert.equal((await selectRerankedEvidence(hybrid,{queryText:'q'},{settings:{...settings,mode:'disabled'},score})).rerankTrace.status,'disabled');
 assert.equal((await selectRerankedEvidence({...hybrid,rows:[]},{queryText:'q'},{settings,score})).rerankTrace.status,'not-applicable');
 assert.throws(()=>localRerankerSettings({AUTO_R_RERANK_CANDIDATES:'1000'}),{code:'RERANK_CONFIG_INVALID'});
 const controller=new AbortController();controller.abort(new Error('Stopped'));
 await assert.rejects(selectRerankedEvidence(hybrid,{queryText:'q',signal:controller.signal},{settings,score}),/Stopped/);
 const during=new AbortController();await assert.rejects(selectRerankedEvidence(hybrid,{queryText:'q',signal:during.signal},{settings,score:async()=>{during.abort(new Error('Stopped during scoring'));throw during.signal.reason;}}),/Stopped during scoring/);
});
test('score responses bind every unique input and oversized inputs do not silently disappear',async()=>{
 assert.throws(()=>validateRerankerScores({scores:[{id:'A',score:.5}],excluded:[],inputTokens:5},rows),{code:'RERANK_OUTPUT_INCOMPLETE'});
 assert.throws(()=>validateRerankerScores({scores:[{id:'A',score:.5},{id:'A',score:.6}],excluded:['B'],inputTokens:5},rows),{code:'RERANK_OUTPUT_INVALID'});
 const result=await selectRerankedEvidence(hybrid,{queryText:'q'},{settings,score:async()=>({scores:[{id:'A',score:.5}],excluded:['B'],inputTokens:5})});
 assert.equal(result.rerankTrace.reason,'RERANK_INPUT_TOO_LONG');assert.equal(result.sources.length,2);
});
test('worker spawn failure is bounded, releases pending state and validates input before starting',async()=>{
 const worker=new LocalReranker({...settings,python:'/nonexistent/auto-r-python',timeoutMs:1000});
 await assert.rejects(worker.score('q',[{id:'a',text:'hello'}]),{code:'RERANK_PROCESS_FAILED'});assert.equal(worker.pending,null);
 await assert.rejects(worker.score('q',[{id:'a',text:'x'},{id:'a',text:'y'}]),{code:'RERANK_INPUT_INVALID'});worker.stop();
});
test('a timed-out or cancelled worker is killed, concurrent work falls back, and the slot is reusable',async()=>{
 let kills=0;
 class StalledWorker extends LocalReranker {start(){this.child={stdin:{write(){},destroy(){}},kill(){kills++;}};}}
 const worker=new StalledWorker({...settings,timeoutMs:20});
 const pending=worker.score('q',[{id:'a',text:'hello'}]);
 await assert.rejects(worker.score('q',[{id:'b',text:'other'}]),{code:'RERANK_BUSY'});
 await assert.rejects(pending,{code:'RERANK_TIMEOUT'});assert.equal(kills,1);assert.equal(worker.pending,null);
 const controller=new AbortController(),next=worker.score('q',[{id:'a',text:'hello'}],{signal:controller.signal});controller.abort(new Error('Stopped by user'));
 await assert.rejects(next,/Stopped by user/);assert.equal(kills,2);assert.equal(worker.pending,null);worker.stop();
});
