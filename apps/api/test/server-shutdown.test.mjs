import test from 'node:test';
import assert from 'node:assert/strict';
import {createServerShutdown} from '../src/services/server-shutdown.mjs';
import http from 'node:http';
test('shutdown stops each background service once and waits for database cleanup',async()=>{
 const events=[];let close,stopDone;
 const shutdown=createServerShutdown({server:{close:callback=>{close=callback;}},stoppers:[()=>{events.push('stop');return new Promise(resolve=>{stopDone=resolve;});}],closeDatabase:async()=>events.push('database'),exit:code=>events.push(code),log:()=>{},graceMs:1000,cleanupMs:1000});
 const a=shutdown(),b=shutdown();assert.equal(a,b);assert.deepEqual(events,['stop']);close();await Promise.resolve();assert.deepEqual(events,['stop']);stopDone();assert.deepEqual(await a,{code:0,reason:'drained'});assert.deepEqual(events,['stop','database',0]);
});
test('unresponsive HTTP connections and database cleanup cannot keep the old service alive indefinitely',{timeout:2000},async()=>{
 let disconnected=0,exits=0;
 const shutdown=createServerShutdown({server:{close:()=>{},closeAllConnections:()=>{disconnected++;}},closeDatabase:()=>new Promise(()=>{}),exit:()=>{exits++;},log:()=>{},graceMs:10,cleanupMs:10});
 const result=await shutdown();assert.equal(result.code,1);assert.equal(result.reason,'cleanup-timeout');assert.equal(disconnected,1);assert.equal(exits,1);assert.equal(await shutdown(),result);
});
test('cleanup failures and late callbacks are reported without duplicate exit',async()=>{
 let close;const exits=[];
 const shutdown=createServerShutdown({server:{close:callback=>{close=callback;}},stoppers:[()=>{throw new Error('stop failure');}],closeDatabase:async()=>{throw new Error('pool failure');},exit:code=>exits.push(code),log:()=>{},graceMs:1000,cleanupMs:1000});
 const result=shutdown();close();assert.equal((await result).reason,'cleanup-failed');close();assert.deepEqual(exits,[1]);
});
test('real HTTP shutdown closes an unfinished request after its grace period',{skip:process.env.RUN_SERVER_SHUTDOWN_TESTS!=='1',timeout:5000},async t=>{
 let seen;const received=new Promise(resolve=>{seen=resolve;});const server=http.createServer(()=>seen());
 t.after(()=>{server.closeAllConnections();server.close();});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const request=http.get(`http://127.0.0.1:${server.address().port}/unfinished`);request.on('error',()=>{});t.after(()=>request.destroy());await received;
 let cleaned=false,code;const shutdown=createServerShutdown({server,closeDatabase:async()=>{cleaned=true;},exit:value=>{code=value;},log:()=>{},graceMs:20,cleanupMs:100});
 const result=await shutdown();assert.equal(server.listening,false);assert.equal(result.reason,'connections-timeout');assert.equal(cleaned,true);assert.equal(code,1);
});
