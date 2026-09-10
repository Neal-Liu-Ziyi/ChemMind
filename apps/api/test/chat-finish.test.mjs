import test from 'node:test';
import assert from 'node:assert/strict';
import {executeChatWorkflow} from '../src/services/research-chat-service.mjs';
import {retainedResearchEvidence} from '../src/services/chat-finish-service.mjs';

const paper={title:'Measured catalyst stability',doi:'10.1234/stability',documentId:'D',readSources:[{key:'D:p2:10',documentId:'D',pageNumber:2,section:'results',text:'Measured activity decreased in the third cycle.',title:'Measured catalyst stability',kind:'full-text'}]};
const job={id:'CLOSING',projectId:'P',language:'en',message:'Find more catalyst evidence',progress:{finishRequested:true},budget:{perCallTokens:48000,totalTokens:85000,modelCalls:8},resumeState:{calls:{},finishInput:{progress:{candidates:440,acquired:2,pages:41,researchState:{papers:[paper],notes:[{reason:'The retained study reports a decrease in activity.'}],coverage:[{dimension:'recyclability',status:'conflicting',note:'Activity retention is uncertain.'}]},literatureAcquisition:[{...paper,status:'acquired',reasonCode:'downloaded'}]},budgetRequest:{usedTokens:85000,usedCalls:8}}}};
const noExtraWork={generate:async()=>assert.fail('No model allowance remains'),progress:async()=>{},checkpoint:async()=>{},scholarAdapter:{search:async()=>assert.fail('Finishing must not search')},acquisitionAdapter:{acquire:async()=>assert.fail('Finishing must not download')}};
test('finishing exhausted research returns findings, verifiable excerpts and literature instead of cancellation',async()=>{
  const result=await executeChatWorkflow(job,noExtraWork);
  assert.equal(result.stopReason,'researcher-finished');assert.equal(result.partial,true);assert.equal(result.closingMode,'retained-records');
  assert.match(result.answer,/Measured activity decreased/);assert.match(result.answer,/Literature list/);assert.match(result.answer,/Unresolved questions/);
  assert.equal(result.citations[0].documentId,'D');assert.equal(result.citations[0].pageNumber,2);assert.equal(result.statistics.pages,41);
});
test('finishing with remaining allowance compiles immediately without another model request',async()=>{
  let calls=0;
  const current=structuredClone(job);current.resumeState.finishInput.budgetRequest={usedTokens:20000,usedCalls:3};
  const result=await executeChatWorkflow(current,{...noExtraWork,generate:async request=>{
    calls++;assert.equal(request.context.sources[0].id,'S1');assert.ok(request.maxTotalTokens<=65000);
    return {output:{answer:'The retained result reports declining activity [S1].',citationIds:['S1']},usage:{input_tokens:1000,output_tokens:200}};
  }});
  assert.equal(calls,0);assert.equal(result.closingMode,'retained-records');assert.equal(result.budgetUsage.tokens,20000);assert.match(result.answer,/Literature list/);
  assert.equal(result.citations[0].documentId,'D');assert.match(result.citations[0].url,/\/literature\/D\/file#page=2/);
});
test('invalid citations or provider failure fall back to retained evidence and never ask for more budget',async()=>{
  for(const generate of [async()=>{throw Object.assign(new Error('budget'),{code:'MODEL_CONTEXT_BUDGET_EXCEEDED'});},async()=>({output:{answer:'Invented source [S99].',citationIds:['S99']},usage:{input_tokens:10,output_tokens:10}})]){
    const current=structuredClone(job);current.resumeState.finishInput.budgetRequest={usedTokens:1000,usedCalls:1};
    const result=await executeChatWorkflow(current,{...noExtraWork,generate});
    assert.equal(result.closingMode,'retained-records');assert.match(result.answer,/Measured activity decreased/);assert.ok(!result.answer.includes('S99'));
  }
});
test('older cancelled jobs still get a literature list without inventing missing reading records',async()=>{
  const old={...job,resumeState:null,progress:{finishRequested:true,candidates:440,acquired:2,pages:41,literatureAcquisition:[{title:'Known paper',doi:'10.1234/paper',documentId:'D'}]}};
  const result=await executeChatWorkflow(old,noExtraWork);assert.match(result.answer,/source excerpts were not restored/);assert.match(result.answer,/Known paper/);assert.equal(result.citations.length,0);
  assert.equal(retainedResearchEvidence(old).usageKnown,false);
});
test('a restarted finalization does not spend the report allowance twice',async()=>{
  const current=structuredClone(job);current.progress.finalizationStarted=true;current.resumeState.finishInput.budgetRequest={usedTokens:20000,usedCalls:3};
  const result=await executeChatWorkflow(current,noExtraWork);assert.equal(result.closingMode,'retained-records');
});
test('closing a cache-aware task uses fresh-token balance while retaining raw usage',async()=>{
 const current=structuredClone(job);current.budget={perCallTokens:48000,totalTokens:50000,modelCalls:8,accounting:'uncached-input-output-v1'};
 const usage={input_tokens:40000,output_tokens:1000,input_tokens_details:{cached_tokens:35000}};
 current.resumeState.calls={1:{result:{usage}},2:{result:{usage}}};current.resumeState.finishInput.budgetRequest={usedTokens:12000,rawTokens:82000,usedCalls:2};
 const result=await executeChatWorkflow(current,{...noExtraWork,generate:async request=>{assert.equal(request.maxTotalTokens,38000);return {output:{answer:'Activity declined [S1].',citationIds:['S1']},usage:{input_tokens:1000,output_tokens:200,input_tokens_details:{cached_tokens:500}}};}});
 assert.equal(result.budgetUsage.tokens,82000);assert.equal(result.budgetUsage.chargedTokens,12000);assert.equal(result.budgetUsage.exceeded,false);
});
