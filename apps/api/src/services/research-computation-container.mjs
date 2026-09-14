import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile} from 'node:fs/promises';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {validateComputationRequest,computationResult} from './research-computation-policy.mjs';
const run=promisify(execFile),imageName='auto-r-computation:py311-v1';
const failure=(code,message)=>Object.assign(new Error(message),{code});
const docker=async(args,options={})=>(await run('docker',args,{timeout:20000,maxBuffer:1000000,...options})).stdout.trim();
const workspace=crypto.createHash('sha256').update(fileURLToPath(new URL('../../../../',import.meta.url))).digest('hex');
export function computationContainerArgs(name,image,expiresAt=Date.now()+60000){
 if(!/^auto-r-compute-[a-f0-9-]{36}$/.test(name)||!/^sha256:[a-f0-9]{64}$/.test(image))throw failure('COMPUTATION_CONTAINER_ID_INVALID','计算容器身份无效。');
 if(!Number.isSafeInteger(expiresAt)||expiresAt<=0||expiresAt>Date.now()+300000)throw failure('COMPUTATION_DEADLINE_INVALID','计算截止时间无效。');
 return ['create','--name',name,'--label',`org.auto-r.computation.task=${name}`,'--label',`org.auto-r.computation.workspace=${workspace}`,'--label',`org.auto-r.computation.expires-at=${expiresAt}`,'--network','none','--read-only','--memory','256m','--memory-swap','256m','--cpus','1','--pids-limit','32','--cap-drop','ALL','--security-opt','no-new-privileges','--user','65534:65534','--log-driver','none','--tmpfs','/tmp:rw,noexec,nosuid,size=16m','--shm-size','1m','--ulimit','core=0:0','--interactive',image];
}
export async function cleanupExpiredComputationContainers(){
 const signal=AbortSignal.timeout(15000),ids=(await docker(['ps','-aq','--no-trunc','--filter',`label=org.auto-r.computation.workspace=${workspace}`],{signal})).split('\n').filter(id=>/^[a-f0-9]{64}$/.test(id)).slice(-10);if(!ids.length)return 0;
 const containers=JSON.parse(await docker(['inspect',...ids],{signal})),now=Date.now();
 const expired=containers.filter(c=>ids.includes(c.Id)&&/^[a-f0-9]{64}$/.test(c.Id)&&c.Config.Labels?.['org.auto-r.computation.workspace']===workspace&&c.Name===`/${c.Config.Labels?.['org.auto-r.computation.task']}`&&/^\/auto-r-compute-[a-f0-9-]{36}$/.test(c.Name)&&Number.isSafeInteger(Number(c.Config.Labels?.['org.auto-r.computation.expires-at']))&&Number(c.Config.Labels['org.auto-r.computation.expires-at'])>0&&Number(c.Config.Labels['org.auto-r.computation.expires-at'])<=now).map(c=>c.Id);
 if(expired.length)await docker(['rm','--force',...expired],{signal});return expired.length;
}
export function startComputationCleanupLoop(){let stopped=false,busy=false,reported=false,active=Promise.resolve();const tick=()=>{if(stopped||busy)return;busy=true;active=cleanupExpiredComputationContainers().then(()=>{reported=false;}).catch(()=>{if(!reported)console.warn('Computation container cleanup deferred; Docker may be unavailable.');reported=true;}).finally(()=>{busy=false;});};const timer=setInterval(tick,10000);timer.unref();tick();return()=>{stopped=true;clearInterval(timer);return active;};}
export async function computationContainerStatus(){
 try{
  const [image]=JSON.parse(await docker(['image','inspect',imageName]));
  const runnerHash=crypto.createHash('sha256').update(await readFile(new URL('../../../../services/computation-worker/runner.py',import.meta.url))).digest('hex');
  const supervisorHash=crypto.createHash('sha256').update(await readFile(new URL('../../../../services/computation-worker/supervisor.py',import.meta.url))).digest('hex');
  if(image.Config.Labels?.['org.auto-r.computation.version']!=='2'||image.Config.Labels?.['org.auto-r.computation.runner-sha256']!==runnerHash||image.Config.Labels?.['org.auto-r.computation.supervisor-sha256']!==supervisorHash||JSON.stringify(image.Config.Entrypoint)!==JSON.stringify(['python','-I','-B','/app/supervisor.py']))throw new Error('Stale computation image');
  return {ready:true,imageId:image.Id,runnerHash,supervisorHash};
 }catch{return {ready:false,reason:'计算镜像未准备好或已过期，请重新构建。'};}
}
function start(id,input,signal){return new Promise((resolve,reject)=>{
 const child=spawn('docker',['start','--attach','--interactive',id],{stdio:['pipe','pipe','pipe']}),out=[],err=[];let bytes=0,stopped=null;
 const stop=(code,message)=>{if(stopped)return;stopped=failure(code,message);child.kill('SIGKILL');};
 const timer=setTimeout(()=>stop('PROCESS_TIMEOUT','计算超过执行时间。'),input.limits.maxDurationMs);
 const aborted=()=>stop('PROCESS_CANCELLED','计算已取消。');signal?.addEventListener('abort',aborted,{once:true});if(signal?.aborted)aborted();
 for(const [stream,target] of [[child.stdout,out],[child.stderr,err]])stream.on('data',chunk=>{bytes+=chunk.length;if(bytes>input.limits.maxOutputBytes)stop('PROCESS_OUTPUT_QUOTA_EXCEEDED','计算输出超过额度。');else target.push(chunk);});
 const done=()=>{clearTimeout(timer);signal?.removeEventListener('abort',aborted);};
 child.once('error',error=>{done();reject(error);});child.once('close',code=>{done();stopped?reject(stopped):resolve({code,stdout:Buffer.concat(out).toString('utf8'),stderr:Buffer.concat(err).toString('utf8')});});
 child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify(input)+'\n');
});}
export async function executeContainerComputation(request,{signal}={}){
 const input=validateComputationRequest(request);signal?.throwIfAborted();const runtime=await computationContainerStatus();
 if(!runtime.ready)throw failure('COMPUTATION_RUNTIME_UNAVAILABLE',runtime.reason);
 const name=`auto-r-compute-${crypto.randomUUID()}`;let id;
 try{
  const expiresAt=Date.now()+input.limits.maxDurationMs+30000;
  id=await docker(computationContainerArgs(name,runtime.imageId,expiresAt));if(!/^[a-f0-9]{64}$/.test(id))throw failure('COMPUTATION_CONTAINER_ID_INVALID','计算容器身份无效。');
  const [created]=JSON.parse(await docker(['inspect',id])),c=created.HostConfig;
  if(c.Memory!==268435456||c.MemorySwap!==268435456||c.NanoCpus!==1000000000||c.PidsLimit!==32||!c.ReadonlyRootfs||c.NetworkMode!=='none'||c.ShmSize!==1048576||c.LogConfig.Type!=='none'||created.Config.User!=='65534:65534'||!c.CapDrop.includes('ALL')||!c.SecurityOpt.some(s=>s.startsWith('no-new-privileges'))||created.Mounts.some(m=>!['tmpfs'].includes(m.Type))||c.Tmpfs?.['/tmp']!=='rw,noexec,nosuid,size=16m')throw failure('COMPUTATION_LIMITS_MISMATCH','计算容器的实际限制与要求不一致。');
  signal?.throwIfAborted();if(Date.now()>=expiresAt)throw failure('PROCESS_TIMEOUT','计算准备超过截止时间。');const result=await start(id,input,signal),[finished]=JSON.parse(await docker(['inspect',id]));
  if(finished.State.OOMKilled)throw failure('COMPUTATION_MEMORY_LIMIT','计算超过内存额度。');
  if(result.code===124)throw failure('PROCESS_TIMEOUT','计算超过独立监督进程的执行时间限制。');
  if(result.code===125)throw failure('PROCESS_OUTPUT_QUOTA_EXCEEDED','计算的标准输出和错误输出合计超过额度。');
  if(result.code!==0)throw Object.assign(failure(/No space left on device|File too large/.test(result.stderr)?'COMPUTATION_STORAGE_LIMIT':'COMPUTATION_FAILED','计算未完成，请检查程序或资源额度。'),{details:{exitCode:result.code,stderr:result.stderr.slice(0,2000)}});
  return {...computationResult(input,result.stdout),runtime:{language:'python',isolation:'docker',imageId:runtime.imageId,runnerHash:runtime.runnerHash,supervisorHash:runtime.supervisorHash,memoryBytes:c.Memory,scratchBytes:16777216,maxProcesses:c.PidsLimit}};
 }finally{
  // The generated UUID name also identifies our container if create succeeded
  // but its client response was interrupted. No existing container is targeted.
  await docker(['rm','--force',id&&/^[a-f0-9]{64}$/.test(id)?id:name]).catch(error=>{if(!String(error.stderr).includes('No such container'))throw error;});
 }
}
