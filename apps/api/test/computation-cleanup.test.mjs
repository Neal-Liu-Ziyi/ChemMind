import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {computationContainerArgs,computationContainerStatus,cleanupExpiredComputationContainers} from '../src/services/research-computation-container.mjs';
const run=promisify(execFile),docker=async args=>(await run('docker',args,{timeout:10000,maxBuffer:1000000})).stdout.trim();
test('container supervisor enforces time and combined stdout/stderr quotas after its client disappears',{skip:process.env.RUN_COMPUTATION_CONTAINER_TESTS!=='1',timeout:20000},async()=>{
 for(const scenario of [
  {exit:'124',duration:800,output:4000,program:"import signal, time\nsignal.signal(signal.SIGALRM, signal.SIG_IGN)\nprint('STARTED', flush=True)\ntime.sleep(30)\nRESULT={}"},
  {exit:'125',duration:5000,output:1024,program:"import sys, time\nprint('STARTED', flush=True)\ntime.sleep(0.3)\nprint('x'*700, flush=True)\nprint('y'*700, file=sys.stderr, flush=True)\nRESULT={}"}
 ]){
 const runtime=await computationContainerStatus();assert.equal(runtime.ready,true);let id,client;
 try{
  id=await docker(computationContainerArgs(`auto-r-compute-${randomUUID()}`,runtime.imageId,Date.now()+60000));
  client=spawn('docker',['start','--attach','--interactive',id],{stdio:['pipe','pipe','pipe']});
  const started=new Promise((resolve,reject)=>{let output='';const timer=setTimeout(()=>reject(new Error('Computation did not start')),5000);client.stdout.on('data',chunk=>{output+=chunk;if(output.includes('STARTED')){clearTimeout(timer);resolve();}});client.once('error',error=>{clearTimeout(timer);reject(error);});client.once('close',()=>{clearTimeout(timer);if(!output.includes('STARTED'))reject(new Error('Computation exited before its start marker'));});});
  client.stdin.on('error',()=>{});
  client.stdin.end(JSON.stringify({sources:[],limits:{maxDurationMs:scenario.duration,maxOutputBytes:scenario.output},program:scenario.program})+'\n');
  await started;client.kill('SIGKILL');
  assert.equal(await docker(['wait',id]),scenario.exit,'PID 1 must enforce limits without the host timers or stream counters');
  const [finished]=JSON.parse(await docker(['inspect',id]));assert.equal(finished.State.Running,false);assert.ok(Date.now()<Number(finished.Config.Labels['org.auto-r.computation.expires-at']),'Stopped before the host cleanup deadline');
 }finally{client?.kill('SIGKILL');if(id)await docker(['rm','--force',id]).catch(()=>{});}
 }
});
test('expired owned computation containers are removed without stopping a live task',{skip:process.env.RUN_COMPUTATION_CONTAINER_TESTS!=='1',timeout:30000},async()=>{
 const runtime=await computationContainerStatus();assert.equal(runtime.ready,true);const ids=[];
 try{
  for(const expiresAt of [Date.now()-1000,Date.now()+60000]){const args=computationContainerArgs(`auto-r-compute-${randomUUID()}`,runtime.imageId,expiresAt);args.splice(args.length-1,0,'--entrypoint','python');args.push('-c','import time; time.sleep(20)');const id=await docker(args);ids.push(id);await docker(['start',id]);}
  await cleanupExpiredComputationContainers();await assert.rejects(docker(['inspect',ids[0]]));const [live]=JSON.parse(await docker(['inspect',ids[1]]));assert.equal(live.State.Running,true);
 }finally{for(const id of ids)await docker(['rm','-f',id]).catch(()=>{});}
});
