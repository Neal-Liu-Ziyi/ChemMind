import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomUUID} from 'node:crypto';
import {mkdtemp,writeFile} from 'node:fs/promises';
const run=promisify(execFile);
const docker=async args=>(await run('docker',args,{timeout:20000,maxBuffer:1000000})).stdout.trim();
// Reuse an installed image solely as a disposable kernel-limit probe. Never
// invoke its database entrypoint or mount host files/credentials/sockets.
const image=await docker(['image','inspect','postgres:16-alpine','--format','{{.Id}}']);
if(!/^sha256:[a-f0-9]{64}$/.test(image))throw new Error('Installed image identity unavailable');
const name=`auto-r-computation-limit-${randomUUID()}`;let id;
try{
 id=await docker(['create','--name',name,'--network','none','--read-only','--memory','64m','--memory-swap','64m','--cpus','1','--pids-limit','16','--cap-drop','ALL','--security-opt','no-new-privileges','--user','65534:65534','--log-driver','none','--tmpfs','/var/lib/postgresql/data:rw,noexec,nosuid,size=1m','--entrypoint','sh',image,'-c',"awk 'BEGIN {for(i=0;i<100000;i++) a[i]=sprintf(\"%01024d\",i); print \"LIMIT_NOT_ENFORCED\"}'"]);
 if(!/^[a-f0-9]{64}$/.test(id))throw new Error('Unexpected probe container identity');
 const [created]=JSON.parse(await docker(['inspect',id])),c=created.HostConfig;
 if(c.Memory!==67108864||c.MemorySwap!==67108864||c.PidsLimit!==16||c.NetworkMode!=='none'||!c.ReadonlyRootfs||created.Mounts.some(m=>m.Type==='bind'||m.Type==='volume'))throw new Error('Probe isolation configuration differs from requested limits');
 let executionError=null;try{await docker(['start','-a',id]);}catch(error){executionError=error.code;}
 const [finished]=JSON.parse(await docker(['inspect',id]));
 const report={imageId:image,memoryBytes:c.Memory,memoryAndSwapBytes:c.MemorySwap,pidsLimit:c.PidsLimit,network:c.NetworkMode,readOnlyRoot:c.ReadonlyRootfs,hostMounts:0,exitCode:finished.State.ExitCode,oomKilled:finished.State.OOMKilled,executionError,scope:'Disposable installed-image kernel memory-limit probe only; not a Python runtime or research calculation acceptance.'};
 const directory=await mkdtemp('runtime/evaluations/computation-container-limits-');await writeFile(`${directory}/report.json`,JSON.stringify(report,null,2));console.log(JSON.stringify({directory,...report}));
 if(!report.oomKilled||report.exitCode!==137)throw new Error('Container memory limit was not proven');
}finally{if(id&&/^[a-f0-9]{64}$/.test(id))await docker(['rm','-f',id]);}
