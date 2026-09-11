import test from 'node:test';
import assert from 'node:assert/strict';
import {retrieveWorkspaceAgenticChunks} from '../src/services/workspace-agentic-retrieval.mjs';
const row=(id,text)=>({id,document_id:'D',chunk_set_id:'SET',extraction_id:'E',title:'Study',eligible:true,kind:'paragraph',ordinal:Number(id.slice(1)),section_path:['Results'],retrieval_text:text,source_objects:{locators:[{pageNumber:1}]}});
const rows=[row('C1','Catalyst activity was measured after reuse.'),row('C2','However, water changed the activity during reuse.')];
function deps(log){return {currentRows:async()=>rows,keyword:async(p,r)=>{log.push(r);return {rows:rows.filter(row=>!r.excludeIds.includes(row.id)).slice(0,1).map(r=>({...r,rank:1}))};},dense:async()=>{throw Object.assign(new Error('Unavailable fixture model'),{code:'CHUNK_DENSE_DISABLED'});},entity:()=>assert.fail('No entities requested')};}
test('workspace bridge uses shared agentic planning, revisions, provenance checks and bounded stop',async()=>{
 const log=[],result=await retrieveWorkspaceAgenticChunks('P',{queryText:'catalyst reuse limitations',documentIds:['D']},deps(log));
 assert.deepEqual(result.rows.map(r=>r.id),['C1','C2']);assert.equal(log.length,2);assert.ok(log[1].queries[0].includes('reported'));assert.ok(log.every(r=>r.documentIds.length===1&&r.documentIds[0]==='D'));
 const trace=result.retrievalTrace.agentic;assert.equal(trace.plan.planVersion,'agentic-retrieval-plan-v1');assert.equal(trace.rounds.length,3);assert.equal(trace.toolCalls,6);assert.equal(trace.semanticCoverage,'not-assessed');assert.ok(['budget-exhausted','no-progress'].includes(trace.stopReason));assert.ok(trace.unavailableChannels.some(c=>c.channel==='graph'));assert.equal(trace.rounds[0].handoffs[0].handoffVersion,'agentic-retrieval-handoff-v1');assert.equal(trace.rounds[0].assessment.quality.evidenceCoverage,0);
});
test('completed rounds survive retry without rerunning channels and changed sources reject replay',async()=>{
 const log=[];let saved;
 await assert.rejects(retrieveWorkspaceAgenticChunks('P',{queryText:'catalyst reuse',documentIds:['D'],onAgenticCheckpoint:async s=>{saved=s;if(s.rounds.length===1&&!s.inFlight)throw new Error('Interrupted after committed round');}},deps(log)),/Interrupted/);assert.equal(log.length,1);
 const resumed=await retrieveWorkspaceAgenticChunks('P',{queryText:'catalyst reuse',documentIds:['D'],agenticState:saved},deps(log));assert.equal(log.length,2);assert.equal(resumed.retrievalTrace.agentic.resumedRounds,1);assert.deepEqual(resumed.rows.map(r=>r.id),['C1','C2']);
 await assert.rejects(retrieveWorkspaceAgenticChunks('P',{queryText:'catalyst reuse',documentIds:['D'],agenticState:saved},{...deps([]),currentRows:async()=>[{...rows[0],chunk_set_id:'NEW'}]}),{code:'PAPER_SOURCE_CHANGED'});
});
test('empty recall is no progress and an aborted call preserves its reserved tool allowance',async()=>{
 const empty=await retrieveWorkspaceAgenticChunks('P',{queryText:'catalyst reuse',documentIds:['D']},{...deps([]),keyword:async()=>({rows:[]})});assert.equal(empty.rows.length,0);assert.equal(empty.retrievalTrace.agentic.stopReason,'no-progress');
 let saved;await assert.rejects(retrieveWorkspaceAgenticChunks('P',{queryText:'catalyst reuse',documentIds:['D'],onAgenticCheckpoint:async s=>{saved=s;throw new Error('Interrupted before channels');}},deps([])),/Interrupted/);assert.ok(saved.inFlight);
 const retry=await retrieveWorkspaceAgenticChunks('P',{queryText:'catalyst reuse',documentIds:['D'],agenticState:saved},deps([]));assert.ok(retry.retrievalTrace.agentic.toolCalls<=6);assert.ok(retry.retrievalTrace.agentic.rounds.length<=2);
 const controller=new AbortController();controller.abort(new Error('Cancelled'));await assert.rejects(retrieveWorkspaceAgenticChunks('P',{queryText:'query',signal:controller.signal},deps([])),/Cancelled/);
});
test('a retrieval deadline preserves completed rounds while user cancellation remains an interruption',async()=>{
 let saved;await assert.rejects(retrieveWorkspaceAgenticChunks('P',{queryText:'catalyst reuse',documentIds:['D'],onAgenticCheckpoint:async s=>{saved=s;if(s.rounds.length===1&&!s.inFlight)throw new Error('Checkpoint');}},deps([])),/Checkpoint/);
 saved.rounds[0].assessment.cumulativeBudget.elapsedSeconds=34;
 const result=await retrieveWorkspaceAgenticChunks('P',{queryText:'catalyst reuse',documentIds:['D'],agenticState:saved},{...deps([]),hybrid:async(p,r)=>new Promise((resolve,reject)=>{const hold=setTimeout(resolve,2000);r.signal.addEventListener('abort',()=>{clearTimeout(hold);reject(r.signal.reason);},{once:true});})});
 assert.deepEqual(result.rows.map(r=>r.id),['C1']);assert.equal(result.retrievalTrace.agentic.stopReason,'duration-limit');assert.equal(result.retrievalTrace.agentic.toolCalls,4);
});
test('candidate caps and request scope remain fixed across retrieval and resume',async()=>{
 const log=[],result=await retrieveWorkspaceAgenticChunks('P',{queryText:'catalyst reuse',documentIds:['D'],maxResults:1},deps(log));assert.equal(result.rows.length,1);assert.equal(log.length,1);assert.equal(result.retrievalTrace.agentic.stopReason,'candidate-limit');
 let saved;await retrieveWorkspaceAgenticChunks('P',{queryText:'catalyst reuse',documentIds:['D'],maxResults:1,onAgenticCheckpoint:async s=>{saved=s;}},deps([]));await assert.rejects(retrieveWorkspaceAgenticChunks('P',{queryText:'catalyst reuse',documentIds:['D'],maxResults:2,agenticState:saved},deps([])),{code:'PAPER_SOURCE_CHANGED'});
});
