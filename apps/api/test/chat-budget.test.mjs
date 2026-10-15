import test from 'node:test';
import assert from 'node:assert/strict';
import {executeChatWorkflow} from '../src/services/research-chat-service.mjs';
import {validateChatBudget,DEFAULT_CHAT_BUDGET,AUTOMATIC_CHAT_BUDGET,createChatBudgetRuntime,tokenUsage,FRESH_TOKEN_ACCOUNTING,renewableChatBudget} from '../src/services/chat-budget-policy.mjs';
import {mapChatJob} from '../src/repositories/research-chat-repository.mjs';

const job={id:'CHAT-BUDGET',projectId:'P',sessionId:'S',sequence:1,purpose:'research',message:'Start literature research',language:'en',onlineAllowed:true,attachmentIds:[]};
const answer={answer:'The paper reports a catalyst comparison [S2].',citationIds:['S2'],researchNotes:'',nextQueries:[],projectMemoryUpdates:[],briefUpdates:[],nextBriefQuestions:[]};
const makeDeps=(extra={})=>({loadState:async()=>({project:{name:'Budget fixture'}}),getChatState:async()=>({jobs:[],files:[],documents:[],legacyMessages:[],intake:{mode:'paused',version:0,fields:{}}}),retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[]}),fileInputs:async()=>({images:[],documents:[]}),progress:async()=>{},capabilityStatus:async()=>({onlineLiterature:{providers:[{id:'crossref',configured:true}]}}),searchLocal:async()=>({results:[]}),searchDense:async()=>({candidates:[]}),...extra});

test('budget validation permits explicit increases only within supported bounds',()=>{
  assert.throws(()=>validateChatBudget(DEFAULT_CHAT_BUDGET),/larger/);
  for(const totalTokens of [-1,1.5,1000001,NaN])assert.throws(()=>validateChatBudget({...DEFAULT_CHAT_BUDGET,totalTokens}));
  assert.deepEqual(validateChatBudget({perCallTokens:96000,totalTokens:200000,modelCalls:12}),{perCallTokens:96000,totalTokens:200000,modelCalls:12});
});
test('automatic research continues past the old incremental allowance but stops at the task ceiling',()=>{
 const budget=createChatBudgetRuntime({...job,budget:AUTOMATIC_CHAT_BUDGET});
 for(let i=0;i<12;i++)budget.account({usage:{input_tokens:49000,output_tokens:1000}});
 assert.doesNotThrow(()=>budget.assertAvailable());
 assert.equal(budget.remainingTokens,400000);
 budget.account({usage:{input_tokens:399000,output_tokens:1000}});
 assert.throws(()=>budget.assertAvailable(),error=>error.code==='CHAT_BUDGET_REQUIRED'&&!error.budgetRequest.canIncrease);
 const calls=createChatBudgetRuntime({...job,budget:AUTOMATIC_CHAT_BUDGET});
 for(let i=0;i<40;i++)calls.account({usage:{input_tokens:10,output_tokens:10}});
 assert.throws(()=>calls.assertAvailable(),error=>error.code==='CHAT_BUDGET_REQUIRED'&&!error.budgetRequest.canIncrease);
});
test('reported cache reads do not consume the fresh-token allowance but remain in raw context totals',()=>{
 const budget=createChatBudgetRuntime({...job,budget:{...DEFAULT_CHAT_BUDGET,accounting:FRESH_TOKEN_ACCOUNTING}});
 for(let i=0;i<3;i++)budget.account({usage:{input_tokens:40000,output_tokens:1000,input_tokens_details:{cached_tokens:35000,cache_write_tokens:2000}}});
 assert.equal(budget.usedTokens,123000);assert.equal(budget.chargedTokens,18000);assert.equal(budget.remainingTokens,67000);assert.doesNotThrow(()=>budget.assertAvailable());
 assert.equal(budget.limits.perCallTokens,48000);assert.equal(budget.accounting.cachedTokens,105000);
 const old=createChatBudgetRuntime(job);old.account({usage:{input_tokens:40000,output_tokens:1000,input_tokens_details:{cached_tokens:35000}}});assert.equal(old.chargedTokens,41000);
});
test('renewal extends cumulative allowance but cannot retry context, truncated output, uncertain usage or cycle limits',()=>{
 const request={reason:'CHAT_BUDGET_REQUIRED',kind:'usage',usedTokens:1000000,usedCalls:40,requiredCallTokens:8000};
 const next=renewableChatBudget(AUTOMATIC_CHAT_BUDGET,request);
 assert.equal(next.totalTokens,2000000);assert.equal(next.modelCalls,80);assert.equal(next.continueAutomatically,true);assert.equal(next.perCallTokens,144000);
 assert.equal(renewableChatBudget(next,{...request,usedTokens:2000000}).totalTokens,3000000);
 for(const reason of ['MODEL_OUTPUT_TRUNCATED','MODEL_CONTEXT_BUDGET_EXCEEDED','MODEL_UNAVAILABLE'])assert.equal(renewableChatBudget(next,{...request,reason}),null);
 assert.equal(renewableChatBudget(next,{...request,requiredCallTokens:200000}),null);
 assert.equal(renewableChatBudget(next,{...request,uncertainTokens:100}),null);
 assert.equal(renewableChatBudget({...next,cycleId:'CYCLE'},request),null);
 const contextRuntime=createChatBudgetRuntime({...job,budget:next});
 const contextRequest=contextRuntime.pause({code:'MODEL_CONTEXT_BUDGET_EXCEEDED',details:{estimatedInputTokens:180000,maxOutputTokens:4000}}).budgetRequest;
 assert.equal(contextRequest.suggested.totalTokens,2000000);assert.equal(contextRequest.suggested.modelCalls,80);
 assert.equal(validateChatBudget(contextRequest.suggested,next).continueAutomatically,true);
});
test('unknown/invalid cache counts never imply a discount; separately reported cache writes count as new input',()=>{
 assert.equal(tokenUsage({input_tokens:1000,output_tokens:100}).fresh,1100);
 assert.equal(tokenUsage({input_tokens:1000,output_tokens:100,input_tokens_details:{cached_tokens:1200}}).fresh,1100);
 assert.deepEqual(tokenUsage({input_tokens:1000,output_tokens:100,cache_read_input_tokens:2000,cache_creation_input_tokens:500}),{input:3500,output:100,cached:2000,cacheKnown:true,total:3600,fresh:1600});
});
test('a low remaining total does not automatically double the per-call allowance',()=>{
 const budget=createChatBudgetRuntime(job);budget.account({usage:{input_tokens:79000,output_tokens:1000}});budget.snapshot.nextAction='report';
 const request=budget.pause({details:{estimatedInputTokens:6000,maxOutputTokens:2000}}).budgetRequest;
 assert.equal(request.requiredCallTokens,8000);assert.equal(request.suggested.perCallTokens,48000);assert.equal(request.suggested.totalTokens,89000);
});

test('an already-generated over-budget final answer is delivered without asking for retroactive approval',async()=>{
  let generated=0,searched=0,acquired=0,ingested=0,read=0;
  const deps=makeDeps({
    scholarAdapter:{search:async()=>{searched++;return {candidates:[{candidateHash:'paper',doi:'10.1234/test',title:'Catalyst study',language:'en',abstractText:'An abstract',access:{status:'open',pdfUrl:'https://paper.example/source.pdf'}}]};}},
    acquisitionAdapter:{acquire:async()=>{acquired++;return {bytes:Buffer.from('PDF'),receipt:{sourceUrl:'https://paper.example/source.pdf'}};}},
    ingest:async()=>{ingested++;return {id:'D',doi:'10.1234/test',title:'Catalyst study',status:'ready',pageCount:1};},
    readSpan:async()=>{read++;return {sourceSpan:{documentTitle:'Catalyst study',textContent:'A catalyst comparison'}};},
    generate:async({outputSchema})=>{
      generated++;
      if(generated===1)return {output:{intent:'research',queries:['catalyst study'],fileIds:[],answer:'',researchNotes:''},usage:{input_tokens:1000,output_tokens:100}};
      if(generated===2)return {output:{candidateIds:['paper']},usage:{input_tokens:1000,output_tokens:100}};
      assert.match(outputSchema.name,/answer/);
      const result={output:answer,usage:{input_tokens:50000,output_tokens:1000},model:'fixture'};
      throw Object.assign(new Error('Model Provider usage exceeded the Run token budget'),{code:'MODEL_TOKEN_BUDGET_EXCEEDED',details:{usage:result.usage},completedResult:result});
    },
  });
  const result=await executeChatWorkflow(job,deps);
  assert.ok(result.warnings.some(w=>w.includes('returned content was kept')));
  assert.equal(result.answer,answer.answer);assert.equal(result.statistics.acquired,1);assert.equal(result.statistics.pages,1);
  assert.deepEqual({generated,searched,acquired,ingested,read},{generated:3,searched:1,acquired:1,ingested:1,read:1});
});

test('context preflight pauses before model execution and resumes the same pending request',async()=>{
  let generated=0;
  const deps=makeDeps({generate:async({maxTotalTokens})=>{generated++;if(maxTotalTokens===48000)throw Object.assign(new Error('Context budget'),{code:'MODEL_CONTEXT_BUDGET_EXCEEDED',details:{estimatedInputTokens:52000,maxOutputTokens:4000}});return {output:{intent:'answer',answer:'A direct response.',queries:[],fileIds:[],researchNotes:''},usage:{input_tokens:53000,output_tokens:100}};}});
  let stopped;
  await assert.rejects(executeChatWorkflow({...job,purpose:'question'},deps),error=>{stopped=error;return error.code==='CHAT_BUDGET_REQUIRED';});
  assert.equal(stopped.budgetRequest.usedTokens,0);
  const result=await executeChatWorkflow({...job,purpose:'question',budget:stopped.budgetRequest.suggested,resumeState:stopped.resumeState},deps);
  assert.equal(result.answer,'A direct response.');assert.equal(generated,2);
});
test('large protected project constraints reach preflight intact and survive budget resume',async()=>{
 const {selectProjectMemories}=await import('../src/repositories/research-memory-policy.mjs'),{tokenSize}=await import('../src/services/literature-analysis-policy.mjs');
 const constraints=Array.from({length:36},(_,i)=>({memoryId:`M${i}`,id:`V${i}`,version:1,category:'constraint',status:'active',evidenceType:'user-confirmed',content:`组别 ${i}。`+'保持原始记录。'.repeat(110)+` 末尾限制-${i}：禁止替换检测方法。`,createdAt:'2026-09-01'}));
 let attempts=0,modelExecutions=0;const observed=[];
 const deps=makeDeps({retrieveSharedContext:async()=>({projectMemory:selectProjectMemories(constraints,'继续',1000),relatedHistory:[],relatedFileIds:[],programExperiences:[],totalMemoryItems:constraints.length}),generate:async({context,maxTotalTokens,maxOutputTokens})=>{
  attempts++;observed.push(context.projectMemory);for(const item of constraints)assert.equal(context.projectMemory.find(m=>m.memoryId===item.memoryId)?.content,item.content);
  const estimatedInputTokens=tokenSize(context);if(estimatedInputTokens+maxOutputTokens>maxTotalTokens)throw Object.assign(new Error('Protected context exceeds this call allowance'),{code:'MODEL_CONTEXT_BUDGET_EXCEEDED',details:{estimatedInputTokens,maxOutputTokens}});
  modelExecutions++;return {output:{intent:'answer',answer:'完整约束已保留，继续按当前记录规划。',queries:[],fileIds:[],projectMemoryUpdates:[]},usage:{input_tokens:estimatedInputTokens,output_tokens:50}};
 }});
 let paused;const bounded={...job,purpose:'question',budget:{perCallTokens:6000,totalTokens:100000,modelCalls:4}};
 await assert.rejects(executeChatWorkflow(bounded,deps),error=>{paused=error;return error.code==='CHAT_BUDGET_REQUIRED';});assert.equal(modelExecutions,0);assert.equal(paused.budgetRequest.usedTokens,0);
 await executeChatWorkflow({...bounded,budget:paused.budgetRequest.suggested,resumeState:paused.resumeState},deps);assert.equal(attempts,2);assert.equal(modelExecutions,1);assert.deepEqual(observed[1],observed[0]);
});

test('budget snapshots are not exposed by public job mapping and legacy failures get a reviewable request',()=>{
  const row={id:'OLD',sequence:1,state:'failed',error_message:'Model Provider usage exceeded the Run token budget',resume_state:{calls:{secret:'private generated output'}},created_at:new Date(),updated_at:new Date()};
  const publicJob=mapChatJob(row);
  assert.equal(publicJob.state,'awaiting-budget');assert.equal(publicJob.budgetRequest.resumeAvailable,false);
  assert.equal('resumeState' in publicJob,false);assert.equal(JSON.stringify(publicJob).includes('private generated output'),false);
});
