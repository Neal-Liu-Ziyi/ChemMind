import test from 'node:test';
import assert from 'node:assert/strict';
import {activitySummary,activityStopReason,cumulativeExecutionTime} from '../src/services/research-activity-service.mjs';
import {appendActivity,normalizeActivityDetails} from '../src/repositories/research-activity-repository.mjs';
import {executeChatWorkflow} from '../src/services/research-chat-service.mjs';

test('legacy completed research reports expose real totals without inventing execution timestamps',()=>{
  const row={id:'J',sequence:1,project_id:'P',session_id:'S',state:'completed',phase:'completed',created_at:'2026-09-08T00:00:00Z',updated_at:'2026-09-08T00:02:00Z',progress:{},result:{kind:'research',partial:true,modelCalls:[{},{},{}],statistics:{candidates:60,acquired:4,pages:20},warnings:['已保留当前报告；补充研究接近预算，可在聊天中继续。']}};
  const result=activitySummary(row);
  assert.equal(result.modelCallCount,3);assert.equal(result.startedAt,null);assert.equal(result.timingEstimated,true);assert.equal(result.elapsedMs,120000);
  assert.equal(result.stopReason,'budget-limit');assert.equal(result.statistics.acquired,4);
  assert.equal(activityStopReason({...row,state:'running',cancel_requested:false,result:{}}),null);
  assert.equal(activityStopReason({...row,state:'queued',result:{stopReason:'budget-limit'}}),null);
  assert.equal(activityStopReason({...row,state:'failed',error_message:'Provider failed',result:{stopReason:'no-further-queries'}}),'execution-failed');
});
test('activity payloads allow only observations and model metadata',async()=>{
  let stored;
  await appendActivity({query:async(_sql,args)=>{stored=JSON.parse(args[4]);}},'J',1,'model-completed',null,{model:'test-model',durationMs:200,requestBody:'private prompt',response:'private response',leaseToken:'secret-value'});
  assert.deepEqual(stored,{model:'test-model',durationMs:200});
});
test('execution timing totals all attempts but excludes budget-decision waiting',()=>{
  const events=[{event_type:'started',created_at:'2026-09-08T10:00:00Z'},{event_type:'phase',phase:'awaiting-budget',created_at:'2026-09-08T10:02:30Z'},{event_type:'requeued',created_at:'2026-09-08T10:05:00Z'},{event_type:'started',created_at:'2026-09-08T10:05:01Z'},{event_type:'completed',created_at:'2026-09-08T10:05:01.040Z'}];
  assert.equal(cumulativeExecutionTime(events,{state:'completed'}),150040);
});
test('activity query counts are distinct from query text, including legacy checkpoints',async()=>{
  const legacy={queries:12,candidates:245};
  assert.deepEqual(normalizeActivityDetails(legacy),{queryCount:12,candidates:245});
  assert.equal(legacy.queries,12);
  assert.deepEqual(normalizeActivityDetails(null),{});
  assert.deepEqual(normalizeActivityDetails({queries:['catalyst',null,2]}),{queries:['catalyst']});
  let stored;
  await appendActivity({query:async(_sql,args)=>{stored=JSON.parse(args[4]);}},'J',1,'checkpoint','writing',legacy);
  assert.deepEqual(stored,{queryCount:12,candidates:245});
});
test('real workflow emits model start/completion and a model failure emits a failure record',async()=>{
  const events=[];
  const deps={loadState:async()=>({project:{name:'P'}}),getChatState:async()=>({jobs:[],files:[],documents:[],legacyMessages:[]}),retrieveSharedContext:async()=>({projectMemory:[],relatedHistory:[],relatedFileIds:[],programExperiences:[]}),fileInputs:async()=>({images:[],documents:[]}),progress:async()=>{},modelActivity:async(type,details)=>events.push({type,...details}),generate:async()=>({model:'test-model',usage:{input_tokens:12,output_tokens:8},output:{intent:'answer',answer:'Hello',queries:[],fileIds:[],researchNotes:''}})};
  const job={id:'J',projectId:'P',sequence:1,message:'Hello',attachmentIds:[],language:'en',onlineAllowed:false};
  await executeChatWorkflow(job,deps);
  assert.deepEqual(events.map(e=>e.type),['model-started','model-completed']);assert.equal(events[1].inputTokens,12);assert.equal(events[1].model,'test-model');
  events.length=0;
  await assert.rejects(executeChatWorkflow(job,{...deps,generate:async()=>{throw Object.assign(new Error('Provider failed'),{code:'MODEL_UNAVAILABLE'});}}),/Provider failed/);
  assert.deepEqual(events.map(e=>e.type),['model-started','model-failed']);assert.equal(events[1].reasonCode,'MODEL_UNAVAILABLE');
});
