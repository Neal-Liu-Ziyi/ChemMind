import test from 'node:test';
import assert from 'node:assert/strict';
import {COMPUTATION_VERSION,validateComputationRequest,computationHash,computationResult} from '../src/services/research-computation-policy.mjs';
import {executeResearchComputation} from '../src/services/research-computation-runtime.mjs';
import {computationContainerArgs} from '../src/services/research-computation-container.mjs';
import {computationActionInput} from '../src/services/research-computation-action.mjs';
const source={x:[0,1,2],y:[1,3,5]};
const request={version:COMPUTATION_VERSION,projectId:'SYNTHETIC-P',method:'OLS linear fit',program:"p=INPUT['points']; x=p['x']; y=p['y']; xm=sum(x)/len(x); ym=sum(y)/len(y); slope=sum((a-xm)*(b-ym) for a,b in zip(x,y))/sum((a-xm)**2 for a in x); RESULT={'slope':slope,'intercept':ym-slope*xm}",expectedOutput:'Slope and intercept of a least-squares line',sources:[{id:'points',version:'1',hash:computationHash(source),value:source}],limits:{maxDurationMs:5000,maxOutputBytes:4000}};
test('computation requests bind every input and bound program/output sizes',()=>{
 assert.deepEqual(validateComputationRequest(request),request);
 for(const changed of [{...request,sources:[]},{...request,sources:[{...request.sources[0],value:{x:[99]}}]},{...request,limits:{...request.limits,maxDurationMs:60000}},{...request,program:''}])assert.throws(()=>validateComputationRequest(changed));
 const result=computationResult(request,'{"slope":2,"intercept":1}');assert.equal(result.output.slope,2);assert.equal(result.outputArtifact.text,'{"slope":2,"intercept":1}');assert.equal(result.formalRecordsWritten,false);assert.equal(result.authority,'derived-computation-only');
 assert.throws(()=>computationResult(request,'NaN'));assert.throws(()=>computationResult(request,'[]'));assert.throws(()=>computationResult(request,'{"value":1e999}'));
 const value={value:Infinity};assert.throws(()=>validateComputationRequest({...request,sources:[{id:'bad',version:'1',hash:computationHash(value),value}]}));
});
test('unverified development runtime stops before running a calculation',async()=>{await assert.rejects(executeResearchComputation(request,{developmentProbe:true,status:async()=>({ready:false})}),{code:'COMPUTATION_RUNTIME_UNAVAILABLE'});});
test('saved computation drafts cannot execute until explicitly ready',()=>{
 const {method,program,expectedOutput,limits}=request,action={kind:'compute',status:'proposed',sourceIds:['points'],questionIds:['Q'],computation:{method,program,expectedOutput,limits}},state={stageQuestion:'Synthetic calculation',status:'awaiting-data',questions:[{id:'Q',text:'Fit points',status:'open'}],nextAction:action},context={project:{id:'SYNTHETIC-P'},contextHash:'H',sourceOptions:[{id:'points',version:1,points:source}]};
 assert.equal(computationActionInput(state,context),null);assert.ok(computationActionInput({...state,nextAction:{...action,status:'ready'}},context));
});
test('production container arguments require immutable image identity and hard resource limits',()=>{
 const args=computationContainerArgs('auto-r-compute-00000000-0000-0000-0000-000000000000','sha256:'+'a'.repeat(64));
 for(const [flag,value] of [['--memory','256m'],['--memory-swap','256m'],['--network','none'],['--log-driver','none'],['--pids-limit','32']])assert.equal(args[args.indexOf(flag)+1],value);
 assert.ok(args.includes('--read-only'));assert.ok(!args.includes('--volume'));assert.throws(()=>computationContainerArgs('existing-container','python:latest'));
});
test('real computation preserves numeric results, cancellation and output limits',{skip:process.env.RUN_COMPUTATION_SANDBOX_TESTS!=='1',timeout:30000},async()=>{
 const result=await executeResearchComputation(request,{developmentProbe:true});assert.deepEqual(result.output,{slope:2,intercept:1});
 await assert.rejects(executeResearchComputation({...request,program:'import time; time.sleep(5); RESULT={}',limits:{...request.limits,maxDurationMs:100}},{developmentProbe:true}),{code:'PROCESS_TIMEOUT'});
 await assert.rejects(executeResearchComputation({...request,program:"RESULT={'large':'x'*10000}"},{developmentProbe:true}),{code:'PROCESS_OUTPUT_QUOTA_EXCEEDED'});
 const controller=new AbortController();controller.abort();await assert.rejects(executeResearchComputation(request,{signal:controller.signal,developmentProbe:true}));
 const active=new AbortController(),timer=setTimeout(()=>active.abort(),100);try{await assert.rejects(executeResearchComputation({...request,program:'import time; time.sleep(5); RESULT={}'},{signal:active.signal,developmentProbe:true}),{code:'PROCESS_CANCELLED'});}finally{clearTimeout(timer);}
});
test('container computation enforces memory, disk, output, cancellation and isolation',{skip:process.env.RUN_COMPUTATION_CONTAINER_TESTS!=='1',timeout:60000},async()=>{
 const result=await executeResearchComputation(request);assert.deepEqual(result.output,{slope:2,intercept:1});assert.equal(result.runtime.memoryBytes,268435456);
 await assert.rejects(executeResearchComputation({...request,program:'b=bytearray(384*1024*1024); b[::4096]=bytes([1])*(len(b)//4096); RESULT={}',limits:{...request.limits,maxDurationMs:10000}}),{code:'COMPUTATION_MEMORY_LIMIT'});
 await assert.rejects(executeResearchComputation({...request,program:"open('/tmp/large','wb').write(bytes(20*1024*1024)); RESULT={}"}),{code:'COMPUTATION_STORAGE_LIMIT'});
 await assert.rejects(executeResearchComputation({...request,program:"RESULT={'x':'x'*10000}"}),{code:'PROCESS_OUTPUT_QUOTA_EXCEEDED'});
 await assert.rejects(executeResearchComputation({...request,program:'import time; time.sleep(5); RESULT={}',limits:{...request.limits,maxDurationMs:100}}),{code:'PROCESS_TIMEOUT'});
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),600);try{await assert.rejects(executeResearchComputation({...request,program:'import time; time.sleep(5); RESULT={}'},{signal:controller.signal}));}finally{clearTimeout(timer);}
 const isolated=await executeResearchComputation({...request,program:"import os, socket\nr={'socket':os.path.exists('/var/run/docker.sock')}\ntry:\n open('/app/write-test','w').write('x'); r['rootWrite']=True\nexcept OSError: r['rootWrite']=False\ntry:\n s=socket.create_connection(('1.1.1.1',443),timeout=0.2); r['network']=True; s.close()\nexcept OSError: r['network']=False\nRESULT=r"});
 assert.deepEqual(isolated.output,{socket:false,rootWrite:false,network:false});
});
