import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {initialProviderCircuitState,acquireProviderCircuitPermit,completeProviderCircuitRequest,DEFAULT_PROVIDER_CIRCUIT_POLICY} from '@auto-r/agent';
import {generateWithConversationSupervisorModel} from '../src/services/model-adapter-service.mjs';
import {acquireAvailableProviderPermit,providerConcurrencySnapshot} from '../src/services/provider-concurrency-service.mjs';

const input={projectId:'queue-test',context:{task:'Synthetic test'},outputSchema:{type:'object'}};
function fixture(key,capacity=2,localLimit=4){
  if(localLimit!=null)process.env.AUTO_R_PROVIDER_CONCURRENCY_LIMITS=JSON.stringify({...JSON.parse(process.env.AUTO_R_PROVIDER_CONCURRENCY_LIMITS||'{}'),[key]:localLimit});
  let state=initialProviderCircuitState(key),peak=0,generated=0,blocked=0;
  const deps={
    executionEnabled:true,
    routeProvider:async()=>({id:'queue-route',status:'selected',selectedProfileId:key,selectedProfileVersion:1,selectedProfile:{profileId:key,version:1,profileHash:'sha256:fixture',modelRef:'fixture',protocol:'openai-compatible-responses'}}),
    assertProviderScopeActive:async()=>{},
    waitForProviderCapacity:()=>delay(2),
    acquireProviderRequest:async()=>{
      const permit=acquireProviderCircuitPermit({state,policy:{...DEFAULT_PROVIDER_CIRCUIT_POLICY,maxConcurrentRequests:capacity}});
      state=permit.state;peak=Math.max(peak,state.activeRequests);if(!permit.allowed)blocked++;return permit;
    },
    completeProviderRequest:async(_binding,_permit,result)=>{state=completeProviderCircuitRequest({state,outcome:result.outcome});},
    adapter:{generate:async()=>{generated++;await delay(20);return {output:{ok:true},usage:{input_tokens:10,output_tokens:5}};}}
  };
  return {deps,stats:()=>({peak,generated,blocked,active:state.activeRequests})};
}

test('four scheduled batches queue behind the persisted two-request circuit without failing',async()=>{
  const f=fixture('queue-two');
  const results=await Promise.all(Array.from({length:4},()=>generateWithConversationSupervisorModel(input,f.deps)));
  assert.equal(results.length,4);assert.equal(f.stats().generated,4);assert.equal(f.stats().peak,2);
  assert.ok(f.stats().blocked>0);assert.equal(f.stats().active,0);assert.equal(providerConcurrencySnapshot('queue-two').active,0);
});

test('configured capacity allows four model calls rather than hard-coding two',async()=>{
  const f=fixture('queue-four',4);
  await Promise.all(Array.from({length:4},()=>generateWithConversationSupervisorModel(input,f.deps)));
  assert.equal(f.stats().peak,4);assert.equal(f.stats().blocked,0);
});

test('capacity wait cancellation never sends a model request or retains a local slot',async()=>{
  const f=fixture('queue-cancel');const controller=new AbortController();
  f.deps.acquireProviderRequest=async()=>({allowed:false,reasonCode:'PROVIDER_BACKPRESSURE'});
  f.deps.waitForProviderCapacity=async()=>controller.abort();
  await assert.rejects(generateWithConversationSupervisorModel({...input,signal:controller.signal},f.deps),error=>error.code==='MODEL_PROVIDER_WAIT_CANCELLED'&&error.details.modelExecutionStarted===false);
  assert.equal(f.stats().generated,0);assert.equal(providerConcurrencySnapshot('queue-cancel').active,0);
});

test('a cancellation concurrent with permit acquisition releases the permit without sending',async()=>{
  const f=fixture('queue-grant-cancel');const controller=new AbortController();const acquire=f.deps.acquireProviderRequest;
  f.deps.acquireProviderRequest=async()=>{const permit=await acquire();controller.abort();return permit;};
  await assert.rejects(generateWithConversationSupervisorModel({...input,signal:controller.signal},f.deps),error=>error.code==='MODEL_PROVIDER_WAIT_CANCELLED'&&error.details.modelExecutionStarted===false);
  assert.equal(f.stats().generated,0);assert.equal(f.stats().active,0);
});

test('true circuit opening stays distinct from busy capacity and never sends',async()=>{
  const f=fixture('queue-open');f.deps.acquireProviderRequest=async()=>({allowed:false,reasonCode:'PROVIDER_CIRCUIT_OPEN'});
  f.deps.waitForProviderCapacity=async()=>assert.fail('open circuits should not enter the capacity queue');
  await assert.rejects(generateWithConversationSupervisorModel(input,f.deps),error=>error.code==='MODEL_PROVIDER_CIRCUIT_OPEN'&&error.details.reasonCode==='PROVIDER_CIRCUIT_OPEN');
  assert.equal(f.stats().generated,0);
});

test('half-open probe contention waits; prolonged busy capacity exits with a retryable preflight error',async()=>{
  let attempts=0;
  const permit=await acquireAvailableProviderPermit({}, {acquire:async()=>++attempts===1?{allowed:false,reasonCode:'PROVIDER_HALF_OPEN_BUSY'}:{allowed:true},wait:async()=>{}});
  assert.equal(permit.allowed,true);assert.equal(attempts,2);
  let time=0;
  await assert.rejects(acquireAvailableProviderPermit({}, {acquire:async()=>({allowed:false,reasonCode:'PROVIDER_BACKPRESSURE'}),now:()=>time,timeoutMs:5,wait:async ms=>{time+=ms;}}),error=>error.code==='MODEL_PROVIDER_CAPACITY_TIMEOUT'&&error.details.modelExecutionStarted===false);
});

test('default local scheduling allows four requests while retaining queued results',async()=>{
 const f=fixture('queue-default-serial',4,null),events=[];
 await Promise.all(Array.from({length:5},()=>generateWithConversationSupervisorModel({...input,onProviderWait:async e=>events.push(e)},f.deps)));
 assert.equal(f.stats().peak,4);assert.equal(f.stats().generated,5);assert.equal(f.stats().active,0);
 assert.ok(events.some(e=>e.reasonCode==='provider-capacity-wait'));
});

test('provider start follows capacity waits so progress can leave the waiting stage',async()=>{
 const f=fixture('queue-stage-events',1,1),events=[];
 await Promise.all(Array.from({length:2},(_,i)=>generateWithConversationSupervisorModel({...input,onProviderWait:async()=>events.push(`wait-${i}`),onProviderStart:async()=>events.push(`start-${i}`)},f.deps)));
 assert.deepEqual(events.filter(e=>e.startsWith('start')),['start-0','start-1']);assert.ok(events.indexOf('wait-1')<events.indexOf('start-1'));
});

test('planning 429 rejections retry centrally, release permits, report waiting, and extend the request deadline',async()=>{
 const f=fixture('queue-retry-plan'),waits=[],events=[],outcomes=[];let attempts=0;
 const complete=f.deps.completeProviderRequest;
 f.deps.completeProviderRequest=async(...args)=>{outcomes.push(args[2].outcome);return complete(...args);};
 f.deps.waitForRateLimit=async ms=>{waits.push(ms);assert.equal(f.stats().active,0);};
 f.deps.adapter.generate=async request=>{
  assert.ok(request.timeoutMs>120000);
  if(++attempts<3)throw Object.assign(new Error('busy'),{details:{status:429,modelExecutionStarted:false,retryAfterMs:0}});
  return {output:{plan:'ready'}};
 };
 const result=await generateWithConversationSupervisorModel({...input,onProviderWait:async e=>events.push(e)},f.deps);
 assert.equal(result.output.plan,'ready');assert.equal(attempts,3);assert.deepEqual(waits,[2000,4000]);
 assert.deepEqual(outcomes,['neutral','neutral','success']);assert.equal(events.length,2);assert.equal(f.stats().active,0);
 assert.equal(providerConcurrencySnapshot('queue-retry-plan').active,0);
});

test('timeouts with unknown remote outcomes are not replayed by the shared request layer',async()=>{
 const f=fixture('queue-timeout');let attempts=0;
 f.deps.adapter.generate=async()=>{attempts++;throw Object.assign(new Error('timeout'),{code:'MODEL_PROVIDER_REQUEST_FAILED',details:{modelExecutionStarted:true}});};
 await assert.rejects(generateWithConversationSupervisorModel(input,f.deps),{code:'MODEL_PROVIDER_REQUEST_FAILED'});
 assert.equal(attempts,1);assert.equal(f.stats().active,0);
});
