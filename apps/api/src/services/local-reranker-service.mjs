import {DEFAULT_PYTHON_EXECUTABLE} from '@auto-r/agent';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('../../../../',import.meta.url));
export const RERANK_MODEL='Qwen/Qwen3-Reranker-0.6B';
export const RERANK_REVISION='e61197ed45024b0ed8a2d74b80b4d909f1255473';
const failure=code=>Object.assign(new Error(code),{code});
export function localRerankerSettings(env=process.env){
 const mode=env.AUTO_R_LOCAL_RERANKER_MODE||'disabled',candidateLimit=Number(env.AUTO_R_RERANK_CANDIDATES||24),timeoutMs=Number(env.AUTO_R_RERANK_TIMEOUT_MS||45000),device=env.AUTO_R_RERANK_DEVICE||'auto';
 if(!['disabled','shadow','enabled'].includes(mode)||!Number.isInteger(candidateLimit)||candidateLimit<4||candidateLimit>100||!Number.isInteger(timeoutMs)||timeoutMs<1000||timeoutMs>180000||!['auto','cpu','mps'].includes(device))throw failure('RERANK_CONFIG_INVALID');
 return {mode,candidateLimit,timeoutMs,device,python:env.AUTO_R_PYTHON_EXECUTABLE||DEFAULT_PYTHON_EXECUTABLE,modelPath:path.resolve(env.AUTO_R_RERANK_MODEL_PATH||path.join(root,'runtime/models/qwen3-reranker-0.6b'))};
}
export class LocalReranker {
 constructor(settings){this.settings=settings;this.child=null;this.pending=null;this.ready=null;this.buffer='';this.idle=null;}
 start(){
  if(this.child)return;
  const env={PATH:process.env.PATH,HOME:process.env.HOME,LANG:'en_US.UTF-8',HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1',TOKENIZERS_PARALLELISM:'false',OMP_NUM_THREADS:'4'};
  const child=spawn(this.settings.python,['-I','-B',path.join(root,'services/reranker/worker.py'),this.settings.modelPath,this.settings.device],{env,stdio:['pipe','pipe','pipe']});
  this.child=child;this.buffer='';
  child.stdout.on('data',chunk=>{
   if(this.child!==child)return;
   this.buffer+=chunk.toString();if(this.buffer.length>1000000){this.stop(failure('RERANK_OUTPUT_LIMIT'));return;}
   const lines=this.buffer.split('\n');this.buffer=lines.pop();
   for(const line of lines){let output;try{output=JSON.parse(line);}catch{this.stop(failure('RERANK_OUTPUT_INVALID'));return;}
    if(output.ready){
     if(output.model!==RERANK_MODEL||output.revision!==RERANK_REVISION||!/^[a-f0-9]{64}$/.test(output.manifestHash)||!['cpu','mps'].includes(output.device)){this.stop(failure('RERANK_MODEL_VERSION'));return;}
     this.ready=output;this.send();
    }else if(output.error&&(!output.requestId||output.requestId===this.pending?.request.requestId)){this.stop(failure(output.error));return;}
    else if(output.requestId===this.pending?.request.requestId){this.finish(null,{...output,model:this.ready.model,revision:this.ready.revision,manifestHash:this.ready.manifestHash,device:this.ready.device});}
    else {this.stop(failure('RERANK_OUTPUT_INVALID'));return;}
   }
  });
  // Do not surface model logs containing source material; only typed failures escape.
  child.stderr.resume();child.stdin.on('error',()=>{if(this.child===child)this.stop(failure('RERANK_PROCESS_FAILED'));});
  child.on('error',()=>{if(this.child===child)this.stop(failure('RERANK_PROCESS_FAILED'));});
  child.on('exit',()=>{if(this.child===child)this.stop(failure('RERANK_PROCESS_EXITED'));});
 }
 send(){if(this.pending&&this.ready&&!this.pending.sent){this.pending.sent=true;this.child.stdin.write(JSON.stringify(this.pending.request)+'\n');}}
 finish(error,result){
  const pending=this.pending;if(!pending)return;
  this.pending=null;clearTimeout(pending.timer);pending.signal?.removeEventListener('abort',pending.onAbort);
  if(error)pending.reject(error);else pending.resolve(result);
  if(this.child){clearTimeout(this.idle);this.idle=setTimeout(()=>this.stop(),60000);this.idle.unref();}
 }
 stop(error=failure('RERANK_STOPPED')){const child=this.child;this.child=null;this.ready=null;this.buffer='';clearTimeout(this.idle);if(child){child.stdin.destroy();child.kill('SIGKILL');}this.finish(error);}
 async score(query,candidates,{signal,timeoutMs=this.settings.timeoutMs}={}){
  signal?.throwIfAborted();if(this.pending)throw failure('RERANK_BUSY');
  if(typeof query!=='string'||!query.trim()||query.length>2000||!Array.isArray(candidates)||!candidates.length||candidates.length>100||new Set(candidates.map(c=>c.id)).size!==candidates.length||candidates.some(c=>typeof c.id!=='string'||!c.id||c.id.length>200||typeof c.text!=='string'||!c.text.trim()||c.text.length>16000))throw failure('RERANK_INPUT_INVALID');
  clearTimeout(this.idle);
  return new Promise((resolve,reject)=>{
   const onAbort=()=>this.stop(signal.reason||failure('RERANK_CANCELLED'));
   const timer=setTimeout(()=>this.stop(failure('RERANK_TIMEOUT')),timeoutMs);
   this.pending={request:{requestId:randomUUID(),query,candidates},resolve,reject,signal,onAbort,timer,sent:false};
   signal?.addEventListener('abort',onAbort,{once:true});this.start();this.send();
  });
 }
}
let shared;
export function getLocalReranker(settings=localRerankerSettings()){
 if(!shared||JSON.stringify(shared.settings)!==JSON.stringify(settings)){shared?.stop();shared=new LocalReranker(settings);}return shared;
}
export function stopLocalReranker(){shared?.stop();shared=null;}
