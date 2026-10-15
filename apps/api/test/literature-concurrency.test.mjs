import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {executeChatWorkflow,lightPlanningContext} from '../src/services/research-chat-service.mjs';
import {createChatBudgetRuntime} from '../src/services/chat-budget-policy.mjs';
import {acquireProviderSlot,noteProviderRateLimit,providerConcurrencySnapshot} from '../src/services/provider-concurrency-service.mjs';
import {tokenSize,evidenceBatchSchema,evidenceAnswerSchema} from '../src/services/literature-analysis-policy.mjs';
const job={id:'parallel',projectId:'P',purpose:'research',sourceMode:'imported',language:'en',onlineAllowed:false,attachmentIds:[],message:'Analyse catalyst recycling.'};
const docs=Array.from({length:26},(_,i)=>({id:`D${String(i).padStart(2,'0')}`,title:`Catalyst paper ${i}`}));
const rows=docs.map((d,i)=>({id:`C${i}`,document_id:d.id,title:d.title,extraction_id:`E${i}`,ordinal:i,rank:1,retrieval_text:'Catalyst activity decreased after three cycles.',members:[{exactText:'Catalyst activity decreased after three cycles.',locators:[{pageNumber:2}]}],source_objects:{locators:[{pageNumber:2}]},issues:[]}));
function fixture(concurrency,overrides={}){
 let active=0,peak=0;const snapshots=[],started=[];
 const deps={batchConcurrency:concurrency,getChatState:async()=>({documents:docs,intake:{fields:{}}}),retrieveChunks:async()=>rows,progress:async()=>{},checkpointExecution:async s=>snapshots.push(s),modelActivity:async()=>{},generate:async input=>{
  const {outputSchema,context}=input;let output;
  if(outputSchema.name.includes('plan'))output={dimensions:['recycling'],queries:['catalyst recycling']};
  else if(outputSchema.name.includes('evidence_batch')){
   active++;peak=Math.max(peak,active);started.push(context.sources[0].id);
   try{await (overrides.batch?overrides.batch(input):delay(context.sources[0].id==='S1'?35:8));}finally{active--;}
   output={facts:context.sources.map(s=>({sourceId:s.id,dimension:'recycling',claim:'Activity declined.',quote:s.text,stance:'contrary',conditions:'Three cycles'})),paperReviews:context.sources.map(s=>({documentId:s.documentId,sourceId:s.id,quote:'',relevance:'analogous',reason:'Related reuse evidence.',nextSections:[]})),limitations:[]};
  }else if(outputSchema.name.includes('coverage'))output={gaps:[],queries:[],sufficient:true};else output={gaps:[],nextReads:[],researchNotes:''};
  return {output,usage:{input_tokens:1000,output_tokens:100},model:'fixture'};
 },...overrides.deps};
 return {deps,snapshots,started,peak:()=>peak};
}
test('four batches overlap, reserve together and merge in stable source order',async()=>{
 const parallel=fixture(4),serial=fixture(1);
 const [p,s]=await Promise.all([executeChatWorkflow(job,parallel.deps),executeChatWorkflow(job,serial.deps)]);
 assert.equal(parallel.peak(),4);assert.equal(serial.peak(),1);assert.equal(p.budgetUsage.tokens,s.budgetUsage.tokens);
 assert.deepEqual(p.analysisNotebook.facts,s.analysisNotebook.facts);assert.equal(p.statistics.inspectedPapers,26);
 assert.equal(Object.keys(parallel.snapshots.at(-1).inFlight).length,0);
 assert.ok(parallel.snapshots.some(snapshot=>Object.keys(snapshot.inFlight).length===4));
});
test('budget reservations cannot over-dispatch and preserve report capacity',()=>{
 const budget=createChatBudgetRuntime({...job,budget:{perCallTokens:48000,totalTokens:40000,modelCalls:4}});
 assert.equal(budget.reserve('a',12000,{keepTokens:14000,keepCalls:1}),true);
 assert.equal(budget.reserve('b',12000,{keepTokens:14000,keepCalls:1}),true);
 assert.equal(budget.reserve('c',12000,{keepTokens:14000,keepCalls:1}),false);
 budget.release('a');budget.account({usage:{input_tokens:4000,output_tokens:1000}});
 assert.equal(budget.reserve('c',8000,{keepTokens:14000,keepCalls:1}),true);
});
test('failed parallel work waits for peers and retains successes for retry',async()=>{
 let fail=true;const f=fixture(4,{batch:async input=>{if(input.context.sources[0].id==='S1'&&fail)throw Object.assign(new Error('Rejected fixture'),{code:'MODEL_PROVIDER_REJECTED',details:{status:400,modelExecutionStarted:false}});await delay(8);}});
 await assert.rejects(executeChatWorkflow(job,f.deps),/Rejected fixture/);
 assert.equal(f.started.length,4);const saved=f.snapshots.at(-1);assert.equal(Object.keys(saved.calls).filter(k=>k.includes('quality-batch')).length,3);
 fail=false;await executeChatWorkflow({...job,resumeState:saved},f.deps);assert.equal(f.started.length,6);
});
test('only explicitly rejected 429 calls retry; the requested cooldown is respected',async()=>{
 let rejected=false;const waits=[];const f=fixture(4,{batch:async input=>{if(input.context.sources[0].id==='S1'&&!rejected){rejected=true;throw Object.assign(new Error('rate limited'),{code:'MODEL_PROVIDER_REJECTED',details:{status:429,modelExecutionStarted:false,retryAfterMs:12}});}},deps:{waitForRetry:async ms=>waits.push(ms)}});
 const result=await executeChatWorkflow(job,f.deps);assert.deepEqual(waits,[12]);assert.equal(f.started.length,6);assert.equal(result.statistics.inspectedPapers,26);
});
test('unknown in-flight outcomes never automatically replay',async()=>{
 const f=fixture(4,{batch:async input=>{if(input.context.sources[0].id==='S1')throw Object.assign(new Error('network interrupted'),{code:'MODEL_PROVIDER_REQUEST_FAILED',details:{modelExecutionStarted:true}});await delay(5);}});
 await assert.rejects(executeChatWorkflow(job,f.deps),/network interrupted/);const snapshot=f.snapshots.at(-1),before=f.started.length;
 assert.ok(Object.keys(snapshot.uncertainReservations).length);
 await assert.rejects(executeChatWorkflow({...job,resumeState:snapshot},f.deps),/结果尚未确认/);assert.equal(f.started.length,before);
});
test('cancellation stops later waves and aborts currently running batch work',async()=>{
 const controller=new AbortController();const f=fixture(4,{batch:input=>delay(1000,undefined,{signal:input.signal})});
 const running=executeChatWorkflow(job,f.deps,controller.signal);const timer=setTimeout(()=>controller.abort(new Error('Research stopped')),25);
 try{await assert.rejects(running);assert.ok(f.started.length<=4);}finally{clearTimeout(timer);}
});
test('provider slots share a ceiling across tasks and rate limits reduce it',async()=>{
 const key='test-provider-limit';process.env.AUTO_R_PROVIDER_CONCURRENCY_LIMITS=JSON.stringify({...JSON.parse(process.env.AUTO_R_PROVIDER_CONCURRENCY_LIMITS||'{}'),[key]:4});const releases=await Promise.all(Array.from({length:4},()=>acquireProviderSlot(key)));
 const abort=new AbortController();const waiting=acquireProviderSlot(key,abort.signal);abort.abort(new Error('stop queued'));
 await assert.rejects(waiting,/stop queued/);noteProviderRateLimit(key,0);assert.equal(providerConcurrencySnapshot(key).limit,2);
 for(const release of releases)release();assert.equal(providerConcurrencySnapshot(key).active,0);
});
test('planning excludes bulk source fields while keeping intent and constraints',()=>{
 const context=lightPlanningContext({researcherMessage:'Analyse project papers',projectBrief:{constraints:{value:'Use ethanol only.',basis:'user-stated'}},instructions:'huge '.repeat(30000),queryInstructions:'huge '.repeat(30000),projectResearchState:{papers:Array(100).fill({text:'huge'.repeat(2000)})},sources:Array(100).fill({text:'huge'.repeat(2000)}),history:[]});
 assert.ok(tokenSize(context)<3500);assert.equal(context.projectBrief.constraints.value,'Use ethanol only.');assert.equal(context.sources,undefined);
 assert.ok(evidenceBatchSchema.schema.properties.facts.items.properties.quote.maxLength);
 assert.equal(evidenceAnswerSchema.schema.properties.researchNotes.maxLength,180);
});
test('large shared context splits batches at the working target without a false quota increase',async()=>{
 const f=fixture(4);const ordinaryState=f.deps.getChatState;
 f.deps.getChatState=async()=>({...await ordinaryState(),intake:{fields:{constraints:{value:'Retain these explicit conditions. '.repeat(1400)}}}});
 const result=await executeChatWorkflow(job,f.deps);
 assert.ok(f.started.length>5);assert.equal(result.budgetUsage.exceeded,false);assert.ok(result.statistics.inspectedPapers>0);
});
