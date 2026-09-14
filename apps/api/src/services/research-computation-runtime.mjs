import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {DEFAULT_PYTHON_EXECUTABLE,LocalSandboxProvider,ProcessSandboxProvider} from '@auto-r/agent';
import {getPythonWorkerStatus} from './python-worker-service.mjs';
import {validateComputationRequest,computationHash,computationResult} from './research-computation-policy.mjs';
import {executeContainerComputation} from './research-computation-container.mjs';
// No public route: callers must bind this request to their durable task and
// recheck current source versions before publishing the returned result.
export async function executeResearchComputation(request,{signal,status=getPythonWorkerStatus,developmentProbe=false}={}){
 const input=validateComputationRequest(request);
 if(!developmentProbe)return executeContainerComputation(input,{signal});
 const availability=await status();
 if(!availability.ready)throw Object.assign(new Error('计算运行环境尚未通过隔离验证。'),{code:'COMPUTATION_RUNTIME_UNAVAILABLE'});
 signal?.throwIfAborted();
 const rootDir=await mkdtemp(path.join(os.tmpdir(),'auto-r-computation-')),local=new LocalSandboxProvider({rootDir});let sandbox;
 try{
  const inputHash=computationHash(input);
  sandbox=await local.provision({runId:`COMPUTE-${inputHash}`,agentId:'computation',projectId:input.projectId,roleId:'computation-worker',quota:{maxFileBytes:200000,maxTotalBytes:1000000,maxFiles:8}});
  const bootstrap=`import json, sys, resource, math
request = json.loads(sys.stdin.readline())
resource.setrlimit(resource.RLIMIT_FSIZE, (request['limits']['maxOutputBytes'], request['limits']['maxOutputBytes']))
cpu = max(1, math.ceil(request['limits']['maxDurationMs'] / 1000))
resource.setrlimit(resource.RLIMIT_CPU, (cpu, cpu))
scope = {'INPUT': {s['id']: s['value'] for s in request['sources']}, '__name__': '__computation__'}
exec(compile(request['program'], '<research-computation>', 'exec'), scope)
result = scope.get('RESULT')
if not isinstance(result, dict):
    raise ValueError('Set RESULT to a JSON-compatible dictionary')
print(json.dumps(result, allow_nan=False, separators=(',', ':')))
`;
  await local.writeTaskModule(sandbox,'compute.py',bootstrap);
  const executed=await new ProcessSandboxProvider({sandboxProvider:local}).execute({sandbox,taskModule:path.join(sandbox.root,'scratch','compute.py'),runtime:{type:'python',executable:process.env.AUTO_R_PYTHON_EXECUTABLE||DEFAULT_PYTHON_EXECUTABLE},stdin:JSON.stringify(input)+'\n',timeoutMs:input.limits.maxDurationMs,outputByteLimit:input.limits.maxOutputBytes,signal});
  return {...computationResult(input,executed.stdout),runtime:{language:'python',isolation:availability.isolation,verifiedAt:availability.verifiedAt}};
 }finally{if(sandbox)await local.destroy(sandbox).catch(()=>{});await rm(rootDir,{recursive:true,force:true});}
}
