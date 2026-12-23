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
let stopping=false,reaperTimer=null;
export function workspaceDirectory(schema,env=process.env){
 if(!/^workspace_[a-f0-9]{32}$/.test(schema))throw accountError('INVALID_WORKSPACE');
 return path.join(env.AUTO_R_ACCOUNTS_ROOT||path.join(path.dirname(env.AUTO_R_UPLOADS_ROOT||path.join(root,'runtime/uploads')),'accounts'),schema);
}
const HOST_PRIVATE_ENV_KEYS=new Set([
 'MODELING_AI_BASE_URL','MODELING_AI_MODEL','MODELING_AI_API_KEY','MODELING_AI_KEYCHAIN_SERVICE','MODELING_AI_KEYCHAIN_ACCOUNT',
 'ANTHROPIC_AI_BASE_URL','ANTHROPIC_AI_MODEL','ANTHROPIC_AI_API_KEY','ANTHROPIC_AI_KEYCHAIN_SERVICE','ANTHROPIC_AI_KEYCHAIN_ACCOUNT',
 'SCHOLARLY_GOOGLE_SCHOLAR_API_KEY','SCHOLARLY_GOOGLE_SCHOLAR_CREDENTIAL_REF',
 'SCHOLARLY_OPENALEX_API_KEY','SCHOLARLY_OPENALEX_CREDENTIAL_REF',
 'SCHOLARLY_UNPAYWALL_EMAIL','SCHOLARLY_UNPAYWALL_EMAIL_CREDENTIAL_REF',
 'AUTO_R_TOOL_VAULT_KEYCHAIN_SERVICE','AUTO_R_MCP_STDIO_PRESETS',
 'AUTO_R_LOGIN_USERNAME','AUTO_R_LOGIN_PASSWORD_HASH',
 'CHEMMIND_SMTP_HOST','CHEMMIND_SMTP_PORT','CHEMMIND_SMTP_USER','CHEMMIND_SMTP_PASSWORD','CHEMMIND_MAIL_FROM'
]);
const ACTIVE_WORK_QUERIES=[
 ['mcp_tasks',"status IN ('queued','running','waiting')"],
 ['research_chat_jobs',"state IN ('queued','running')"],
 ['research_automation_runs',"status IN ('queued','running')"]
];
export async function hasActiveWorkspaceWork(schema,queryFn){
 if(!/^workspace_[a-f0-9]{32}$/.test(schema))return false;
 const runQuery=queryFn||(await import('../repositories/database.mjs')).query;
 const ns=await runQuery('SELECT to_regnamespace($1) AS oid',[schema]);
 if(!ns.rows[0]?.oid)return false;
 for(const [table,clause] of ACTIVE_WORK_QUERIES){
  try{
   const res=await runQuery(`SELECT 1 FROM "${schema}".${table} WHERE ${clause} LIMIT 1`);
   if(res.rowCount>0)return true;
  }catch(error){
   if(error?.code!=='42P01'&&error?.code!=='3F000')throw error;
  }
 }
 return false;
}
function ensureIdleReaper(){
 if(reaperTimer||stopping)return;
 const idleMs=Math.max(10_000,Number(process.env.AUTO_R_WORKSPACE_IDLE_MS||30*60*1000));
 const intervalMs=Math.min(60_000,Math.max(5_000,Math.floor(idleMs/2)));
 reaperTimer=setInterval(async()=>{
  if(stopping)return;
  const limitMs=Math.max(10_000,Number(process.env.AUTO_R_WORKSPACE_IDLE_MS||30*60*1000));
  for(const [schema,record] of [...registry.entries()]){
   if(!record.started||record.stopped||record.inflight>0||Date.now()-record.lastActiveAt<=limitMs)continue;
   const active=await hasActiveWorkspaceWork(schema).catch(()=>true);
   if(!active&&record.inflight===0&&Date.now()-record.lastActiveAt>limitMs){
    await stopWorkspaceProcess(schema).catch(()=>{});
   }
  }
 },intervalMs);
 reaperTimer.unref();
}
const USER_ALLOWED_ENV_KEYS=new Set([
 'MODELING_AI_BASE_URL','MODELING_AI_MODEL','MODELING_AI_API_KEY',
 'SCHOLARLY_GOOGLE_SCHOLAR_API_KEY','SCHOLARLY_GOOGLE_SCHOLAR_CREDENTIAL_REF',
 'SCHOLARLY_OPENALEX_API_KEY','SCHOLARLY_OPENALEX_CREDENTIAL_REF',
 'SCHOLARLY_UNPAYWALL_EMAIL','SCHOLARLY_UNPAYWALL_EMAIL_CREDENTIAL_REF'
]);
function withoutHostCredentials(source){
 return Object.fromEntries(Object.entries(source||{}).filter(([name])=>!HOST_PRIVATE_ENV_KEYS.has(name)));
}
function pickUserCredentials(source){
 return Object.fromEntries(Object.entries(source||{}).filter(([name])=>USER_ALLOWED_ENV_KEYS.has(name)));
}
export async function ensureWorkspaceProcess(account){
 if(stopping)throw accountError('SERVICE_STOPPING',503);
 if(account.status!=='active')throw accountError('ACCOUNT_DISABLED',403);
 const schema=account.workspaceSchema;
 const existing=registry.get(schema);
 if(existing){if(existing.stopped){await existing.stopPromise;return ensureWorkspaceProcess(account);}existing.lastActiveAt=Date.now();return existing.ready;}
 ensureIdleReaper();
 const record={child:null,ready:null,stopped:false,lastActiveAt:Date.now(),inflight:0};registry.set(schema,record);
 record.ready=(async()=>{
  const directory=workspaceDirectory(schema);await mkdir(directory,{recursive:true,mode:0o700});
  await mkdir(path.join(directory,'runtime'),{recursive:true,mode:0o700});
  const key=crypto.randomBytes(32).toString('hex');
  let saved={},userSaved={};
  try{saved=parseEnv(await readFile(path.join(root,'.env'),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  try{userSaved=parseEnv(await readFile(path.join(directory,'.env'),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  const env={...withoutHostCredentials(saved),...withoutHostCredentials(process.env),...pickUserCredentials(userSaved),
   // Never allow the production .env to override an explicitly selected test database.
   DATABASE_URL:process.env.DATABASE_URL||saved.DATABASE_URL,
   AUTO_R_WORKSPACE_SCHEMA:schema,AUTO_R_WORKSPACE_CHILD:'1',AUTO_R_WORKSPACE_KEY:key,
   AUTO_R_WORKSPACE_ACCOUNT_ID:account.id,AUTO_R_WORKSPACE_USERNAME:account.username,
   AUTO_R_WORKSPACE_ENDPOINT:`/mcp/workspaces/${account.id}`,
   AUTO_R_USER_SETTINGS_DIR:directory,
   MODELING_AI_KEYCHAIN_SERVICE:'',MODELING_AI_KEYCHAIN_ACCOUNT:'',
   ANTHROPIC_AI_KEYCHAIN_SERVICE:'',ANTHROPIC_AI_KEYCHAIN_ACCOUNT:'',
   AUTO_R_TOOL_VAULT_KEYCHAIN_SERVICE:'',
   AUTO_R_UPLOADS_ROOT:path.join(directory,'uploads'),AUTO_R_SANDBOX_ROOT:path.join(process.env.AUTO_R_SANDBOX_ROOT||path.join(os.tmpdir(),'auto-r-sandboxes'),'workspaces',schema),
   AUTO_R_EPISODE_EXPORT_DIR:path.join(directory,'episode-exports'),AUTO_R_RUNTIME_ROOT:path.join(directory,'runtime'),
   AUTO_R_ENABLE_PGVECTOR_INDEX:'false',PGVECTOR_INDEX_DATABASE_URL:'',DATABASE_POOL_SIZE:String(process.env.AUTO_R_WORKSPACE_POOL_SIZE||'4'),PORT:'0'};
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
 const record=registry.get(account.workspaceSchema);
 if(record){record.inflight+=1;record.lastActiveAt=Date.now();}
 const headers={...req.headers,'x-chemmind-workspace-key':target.key,'x-chemmind-user':Buffer.from(JSON.stringify({id:account.id,username:account.username,role:account.role,status:account.status})).toString('base64url')};
 delete headers.connection;
 return new Promise(resolve=>{
  let finished=false;
  const finish=()=>{if(finished)return;finished=true;if(record){record.inflight=Math.max(0,record.inflight-1);record.lastActiveAt=Date.now();}resolve();};
  const upstream=http.request({hostname:'127.0.0.1',port:target.port,path:pathname||req.url,method:req.method,headers},response=>{
   res.writeHead(response.statusCode,response.headers);response.pipe(res);response.on('end',finish);response.on('error',()=>{res.destroy();finish();});
  });
  upstream.on('error',()=>{if(!res.headersSent){res.writeHead(503,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'Workspace is reconnecting. Please retry.',code:'WORKSPACE_UNAVAILABLE'}));}else res.destroy();finish();});
  req.on('aborted',()=>{upstream.destroy();finish();});res.on('close',()=>{if(!res.writableEnded)upstream.destroy();finish();});req.pipe(upstream);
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
export async function stopWorkspaceProcesses(){stopping=true;if(reaperTimer){clearInterval(reaperTimer);reaperTimer=null;}await Promise.all([...registry.keys()].map(stopWorkspaceProcess));}
