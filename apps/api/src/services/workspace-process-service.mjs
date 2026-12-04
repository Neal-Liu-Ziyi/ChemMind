import {fork} from 'node:child_process';
import http from 'node:http';
import crypto from 'node:crypto';
import {mkdir,readFile} from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {parseEnv} from 'node:util';
import {accountError} from './account-security.mjs';
const root=fileURLToPath(new URL('../../../../',import.meta.url));
const registry=new Map();
let stopping=false;
export function workspaceDirectory(schema,env=process.env){
 if(!/^workspace_[a-f0-9]{32}$/.test(schema))throw accountError('INVALID_WORKSPACE');
 return path.join(env.AUTO_R_ACCOUNTS_ROOT||path.join(path.dirname(env.AUTO_R_UPLOADS_ROOT||path.join(root,'runtime/uploads')),'accounts'),schema);
}
export async function ensureWorkspaceProcess(account){
 if(stopping)throw accountError('SERVICE_STOPPING',503);
 if(account.status!=='active')throw accountError('ACCOUNT_DISABLED',403);
 const schema=account.workspaceSchema;
 const existing=registry.get(schema);
 if(existing){if(existing.stopped){await existing.stopPromise;return ensureWorkspaceProcess(account);}return existing.ready;}
 const record={child:null,ready:null,stopped:false};registry.set(schema,record);
 record.ready=(async()=>{
  const directory=workspaceDirectory(schema);await mkdir(directory,{recursive:true,mode:0o700});
  await mkdir(path.join(directory,'runtime'),{recursive:true,mode:0o700});
  const key=crypto.randomBytes(32).toString('hex');
  let saved={};try{saved=parseEnv(await readFile(path.join(root,'.env'),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  const env={...saved,...process.env,
   // Never allow the production .env to override an explicitly selected test database.
   DATABASE_URL:process.env.DATABASE_URL||saved.DATABASE_URL,
   AUTO_R_WORKSPACE_SCHEMA:schema,AUTO_R_WORKSPACE_CHILD:'1',AUTO_R_WORKSPACE_KEY:key,
   AUTO_R_WORKSPACE_ACCOUNT_ID:account.id,AUTO_R_WORKSPACE_ENDPOINT:`/mcp/workspaces/${account.id}`,
   AUTO_R_UPLOADS_ROOT:path.join(directory,'uploads'),AUTO_R_SANDBOX_ROOT:path.join(process.env.AUTO_R_SANDBOX_ROOT||path.join(os.tmpdir(),'auto-r-sandboxes'),'workspaces',schema),
   AUTO_R_EPISODE_EXPORT_DIR:path.join(directory,'episode-exports'),AUTO_R_RUNTIME_ROOT:path.join(directory,'runtime'),
   AUTO_R_ENABLE_PGVECTOR_INDEX:'false',PGVECTOR_INDEX_DATABASE_URL:'',DATABASE_POOL_SIZE:'10',PORT:'0'};
  for(const key of ['AUTO_R_RERANK_MODEL_PATH','AUTO_R_PADDLE_OCR_MODEL_ROOT','AUTO_R_DOCLING_MODEL_CACHE'])if(env[key]&&!path.isAbsolute(env[key]))env[key]=path.resolve(root,env[key]);
  const child=fork(path.join(root,'apps/api/src/server.mjs'),[],{cwd:root,env,execArgv:[],stdio:['ignore','pipe','pipe','ipc']});record.child=child;
  const log=createWriteStream(path.join(directory,'runtime/auto-r.log'),{flags:'a',mode:0o600});
  log.on('error',()=>console.error('A workspace log is unavailable.'));
  child.stdout.pipe(log,{end:false});child.stderr.pipe(log,{end:false});child.once('close',()=>log.end());
  const ready=await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{child.kill('SIGTERM');reject(accountError('WORKSPACE_START_TIMEOUT',503));},120000);
   child.once('error',()=>{clearTimeout(timer);reject(accountError('WORKSPACE_START_FAILED',503));});
   child.once('exit',()=>{
    clearTimeout(timer);if(registry.get(schema)===record)registry.delete(schema);reject(accountError('WORKSPACE_START_FAILED',503));
    if(record.started&&!record.stopped&&!stopping){
     const retry=setTimeout(async()=>{
      try{const {accountStore}=await import('../repositories/account-repository.mjs');const current=await accountStore.byId(account.id);if(current?.status==='active')await ensureWorkspaceProcess(current);}
      catch{console.error('A research workspace needs a retry on its next access.');}
     },3000);retry.unref();
    }
   });
   child.on('message',message=>{if(message?.type==='workspace-ready'&&Number.isInteger(message.port)){clearTimeout(timer);record.started=true;resolve({port:message.port,key});}});
  });
  if(record.stopped){child.kill('SIGTERM');throw accountError('ACCOUNT_DISABLED',403);}
  return ready;
 })().catch(error=>{if(registry.get(schema)===record)registry.delete(schema);throw error;});
 return record.ready;
}
export async function proxyWorkspaceRequest(req,res,account,{pathname}={}){
 const target=await ensureWorkspaceProcess(account);
 const headers={...req.headers,'x-chemmind-workspace-key':target.key,'x-chemmind-user':Buffer.from(JSON.stringify({id:account.id,username:account.username,role:account.role,status:account.status})).toString('base64url')};
 delete headers.connection;
 return new Promise(resolve=>{
  const upstream=http.request({hostname:'127.0.0.1',port:target.port,path:pathname||req.url,method:req.method,headers},response=>{
   res.writeHead(response.statusCode,response.headers);response.pipe(res);response.on('end',resolve);response.on('error',()=>res.destroy());
  });
  upstream.on('error',()=>{if(!res.headersSent){res.writeHead(503,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'Workspace is reconnecting. Please retry.',code:'WORKSPACE_UNAVAILABLE'}));}else res.destroy();resolve();});
  req.on('aborted',()=>upstream.destroy());res.on('close',()=>{if(!res.writableEnded)upstream.destroy();});req.pipe(upstream);
 });
}
export async function stopWorkspaceProcess(schema){
 const record=registry.get(schema);if(!record)return;if(record.stopPromise)return record.stopPromise;record.stopped=true;
 record.stopPromise=(async()=>{
  if(!record.child){await record.ready.catch(()=>{});if(!record.child)return;}
  const child=record.child;
  await new Promise(resolve=>{if(child.exitCode!==null||child.signalCode!==null)return resolve();const timer=setTimeout(()=>child.kill('SIGKILL'),40000);child.once('exit',()=>{clearTimeout(timer);resolve();});child.kill('SIGTERM');});
  if(registry.get(schema)===record)registry.delete(schema);
 })();
 return record.stopPromise;
}
export async function stopWorkspaceProcesses(){stopping=true;await Promise.all([...registry.keys()].map(stopWorkspaceProcess));}
