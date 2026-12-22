// Full application on a loopback port and isolated database for computer-use acceptance.
// Stop this process with SIGINT/SIGTERM to remove only its generated test database.
import pg from 'pg';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const testPassword=process.env.MCP_ACCEPTANCE_PASSWORD;
delete process.env.MCP_ACCEPTANCE_PASSWORD;
if(!testPassword||testPassword.length<16||testPassword.length>256)throw new Error('Set a temporary MCP_ACCEPTANCE_PASSWORD (16-256 characters).');
const dbName=`auto_r_mcp_acceptance_${Date.now()}`,serverUrl=process.env.TEST_DATABASE_SERVER_URL||'postgresql://auto_r:auto_r_local@127.0.0.1:54329/postgres';
const admin=new pg.Pool({connectionString:serverUrl});await admin.query(`CREATE DATABASE ${dbName}`);
const url=new URL(serverUrl);url.pathname='/'+dbName;process.env.DATABASE_URL=url.href;process.env.RUN_CHAT_DATABASE_TESTS='1';
const uploads=await mkdtemp(path.join(os.tmpdir(),'auto-r-mcp-acceptance-'));process.env.AUTO_R_UPLOADS_ROOT=uploads;
const db=await import('../apps/api/src/repositories/database.mjs');
await(await import('../apps/api/src/repositories/research-state-repository.mjs')).initializeResearchRepository();
if(process.env.MCP_ACCEPTANCE_MODEL_PROBE==='1'){
 const registry=await(await import('../apps/api/src/services/model-provider-registry-service.mjs')).getModelProviderRegistryStatus();
 const profile=registry.profiles.find(p=>p.currentDeployment&&p.providerKind==='general-llm'&&p.deploymentStatus==='available');
 if(!profile)throw new Error('No configured model for conversation acceptance');
 await(await import('../apps/api/src/services/model-adapter-service.mjs')).evaluateModelProviderAdapter(profile.profileId,profile.version,{researcherConfirmed:true,reason:'Explicitly requested isolated MCP acceptance model probe',idempotencyKey:'mcp-acceptance-probe'});
}
const {createResearchProject}=await import('../apps/api/src/services/research-service.mjs');
const project=(await createResearchProject({name:'MCP 验收 · 测试数据',objective:'验证工具接入和分析闭环，不用于科学结论。'})).project;
if(process.env.MCP_ACCEPTANCE_FIXTURE==='1'){
 const repo=await import('../apps/api/src/repositories/mcp-repository.mjs'),service=await import('../apps/api/src/services/mcp-service.mjs');
 const parsed=await(await import('../apps/api/src/services/mcp-dataset.mjs')).parseMcpDataset({filename:'mcp-experiments.csv',base64:(await readFile(new URL('../tests/fixtures/mcp-experiments.csv',import.meta.url))).toString('base64')});
 const principal={id:'admin:mcp-test',admin:true};await repo.addDataset(principal,project.id,{name:'mcp-experiments.csv / Data',rows:parsed.sheets[0].rows,provenance:{fixture:true}});
 let c=await repo.saveConnection(principal,{name:'MCP acceptance analysis',transport:'stdio',endpoint:'example-analysis',projectIds:[project.id]});c=await service.testConnection(principal,c.id);await repo.approveTools(principal,c.id,{revision:c.revision,tools:[{name:'analyze_yields',effect:'compute',rowParameter:'rows',automatic:true}]});
}
await db.closeDatabase();
const child=spawn(process.execPath,['apps/api/src/server.mjs'],{stdio:'inherit',env:{...process.env,PORT:process.env.MCP_ACCEPTANCE_PORT||'4186',AUTO_R_LOGIN_USERNAME:'mcp-test',AUTO_R_LOGIN_PASSWORD_HASH:crypto.scryptSync(testPassword,'auto-r-local-login-v1',32).toString('hex'),AUTO_R_MCP_SECRET_KEY:crypto.randomBytes(32).toString('hex'),AUTO_R_MCP_ALLOWED_ORIGINS:'http://127.0.0.1:4187',AUTO_R_MCP_BROWSER_ORIGINS:'http://127.0.0.1:4186,http://localhost:4186'}});
console.log(JSON.stringify({url:`http://localhost:${process.env.MCP_ACCEPTANCE_PORT||'4186'}/v2/mcp?projectId=${project.id}`,projectId:project.id,database:dbName}));
let stopping=false;async function cleanup(){if(stopping)return;stopping=true;child.kill('SIGTERM');await new Promise(resolve=>{if(child.exitCode!==null)return resolve();child.once('exit',resolve);});await admin.query(`DROP DATABASE ${dbName}`);await admin.end();await rm(uploads,{recursive:true,force:true});}
process.on('SIGINT',()=>void cleanup());process.on('SIGTERM',()=>void cleanup());child.on('exit',()=>void cleanup());
