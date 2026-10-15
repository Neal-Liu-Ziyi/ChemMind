import test from 'node:test';
import assert from 'node:assert/strict';
import {modelRequestTimeoutMs,withProviderCapacityRetry} from '../src/services/model-request-policy.mjs';
const busy=(retryAfterMs=0)=>Object.assign(new Error('busy'),{details:{status:429,modelExecutionStarted:false,retryAfterMs}});
test('one-call deadlines scale with payload and output and permit an explicit deployment override',()=>{
 const small=modelRequestTimeoutMs({context:{},maxOutputTokens:100},'');
 const large=modelRequestTimeoutMs({context:{text:'a'.repeat(30000)},maxOutputTokens:4000},'');
 assert.ok(small>120000);assert.ok(large>small);
 assert.equal(modelRequestTimeoutMs({},'900000'),900000);
 for(const value of ['nope','0','-1','Infinity'])assert.throws(()=>modelRequestTimeoutMs({},value));
});
test('capacity retries honor Retry-After and have a bounded wait allowance',async()=>{
 let time=0,attempts=0;const waits=[];
 await assert.rejects(withProviderCapacityRetry(async()=>{attempts++;throw busy(5000);},{now:()=>time,wait:async ms=>{waits.push(ms);time+=ms;},maxWaitMs:11000}),e=>e.details.retryExhausted===true);
 assert.deepEqual(waits,[5000,5000]);assert.equal(attempts,3);
});
test('authentication errors, server errors and ambiguous 429 outcomes are not auto-replayed',async()=>{
 for(const details of [{status:401,modelExecutionStarted:false},{status:500,modelExecutionStarted:true},{status:429,modelExecutionStarted:true}]){
  let attempts=0;
  await assert.rejects(withProviderCapacityRetry(async()=>{attempts++;throw Object.assign(new Error('fixture'),{details});},{wait:()=>assert.fail('No retry')}));
  assert.equal(attempts,1);
 }
});
test('cancellation during backoff stops before a second send',async()=>{
 const controller=new AbortController();let attempts=0;
 await assert.rejects(withProviderCapacityRetry(async()=>{attempts++;throw busy();},{signal:controller.signal,wait:async()=>controller.abort()}),{name:'AbortError'});
 assert.equal(attempts,1);
});
