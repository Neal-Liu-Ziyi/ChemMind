import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import pg from 'pg';
import {fork,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,mkdir,readFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function smallPdf(){
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
 const stream='BT /F1 12 Tf 50 740 Td (Private account literature fixture.) Tj ET';objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
 let text='%PDF-1.4\n',offsets=[0];for(let i=0;i<objects.length;i++){offsets.push(Buffer.byteLength(text));text+=`${i+1} 0 obj\n${objects[i]}\nendobj\n`;}
 const xref=Buffer.byteLength(text);text+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`+offsets.slice(1).map(n=>`${String(n).padStart(10,'0')} 00000 n \n`).join('')+`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;return Buffer.from(text);
}
test('accounts isolate complete workspaces, durable sessions, files, workers and MCP',{skip:process.env.RUN_CHAT_DATABASE_TESTS!=='1',timeout:240000},async t=>{
 const dbname=`auto_r_accounts_test_${Date.now()}`,dbServer=process.env.TEST_DATABASE_SERVER_URL||'postgresql://auto_r:auto_r_local@127.0.0.1:54329/postgres';
 const admin=new pg.Pool({connectionString:dbServer});await admin.query(`CREATE DATABASE ${dbname}`);
 const dburl=new URL(dbServer);dburl.pathname=`/${dbname}`;process.env.DATABASE_URL=dburl.href;
 const administratorPassword='original admin test passphrase';
 process.env.AUTO_R_LOGIN_USERNAME='original_researcher';process.env.AUTO_R_LOGIN_PASSWORD_HASH=crypto.scryptSync(administratorPassword,'auto-r-local-login-v1',32).toString('hex');
 const folder=await mkdtemp(path.join(os.tmpdir(),'chemmind-accounts-'));
 const db=await import('../apps/api/src/repositories/database.mjs');
 let server,base,browser;
 const stop=async()=>{if(server&&server.exitCode===null){const child=server;await new Promise(resolve=>{const timeout=setTimeout(()=>child.kill('SIGKILL'),45000);child.once('exit',()=>{clearTimeout(timeout);resolve();});child.kill('SIGTERM');});}};
 t.after(async()=>{await browser?.close();await stop();await db.closeDatabase();await admin.query(`DROP DATABASE ${dbname} WITH (FORCE)`);await admin.end();await rm(folder,{recursive:true,force:true});});
 const {legacyCredential,digest,verifyPassword}=await import('../apps/api/src/services/account-security.mjs');
 // Seed a pre-upgrade login and existing research records before the gateway starts.
 const research=await import('../apps/api/src/repositories/research-state-repository.mjs');
 await research.initializeResearchRepository();
 assert.deepEqual(await research.listProjects(),[]);
 assert.equal((await research.listPrograms())[0].projectCount,0);
 await assert.rejects(research.resetState(research.PUBLIC_PROJECT_ID),/No existing simulation sandbox/);
 assert.deepEqual(await research.listProjects(),[]);
 const originalProject=(await(await import('../apps/api/src/services/research-service.mjs')).createResearchProject({name:'Original research retained'})).project;
 const credential=legacyCredential(),legacyToken=crypto.randomBytes(32).toString('base64url');
 await db.query('INSERT INTO login_sessions(token_hash,username,credential_fingerprint,expires_at,renew_after) VALUES($1,$2,$3,NOW()+INTERVAL \'10 days\',NOW()+INTERVAL \'1 day\')',[digest(legacyToken),credential.username,digest(`${credential.username}:${credential.passwordHash}`)]);
 const start=async()=>{
  let output='';server=fork(path.join(root,'apps/api/src/server.mjs'),[],{cwd:root,execArgv:[],env:{...process.env,PORT:'0',AUTO_R_PUBLIC_SETTINGS_DIR:path.join(folder,'public-settings'),AUTO_R_ACCOUNTS_ROOT:path.join(folder,'accounts'),AUTO_R_UPLOADS_ROOT:path.join(folder,'original-uploads'),AUTO_R_ENABLE_DOCUMENT_STRUCTURE:'false',AUTO_R_ENABLE_OLLAMA_EMBEDDINGS:'false'},stdio:['ignore','pipe','pipe','ipc']});
  base=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Gateway startup timed out')),60000);server.stderr.on('data',b=>{output+=b.toString();});server.stdout.on('data',b=>{const match=b.toString().match(/http:\/\/localhost:(\d+)/);if(match){clearTimeout(timer);resolve(`http://127.0.0.1:${match[1]}`);}});server.once('exit',()=>{clearTimeout(timer);reject(Error(`Gateway exited during startup: ${output.slice(-1500)}`));});});
 };
 // A synthetic host connectivity receipt is shared as readiness, never as research evidence.
 process.env.MODELING_AI_BASE_URL='https://account-test.invalid/v1';process.env.MODELING_AI_MODEL='fixture-model';process.env.MODELING_AI_API_KEY='synthetic-test-only';process.env.AUTO_R_ENABLE_MODEL_ADAPTER='true';
 await(await import('../apps/api/src/services/provider-settings-verification.mjs')).recordSettingsVerification({baseUrl:process.env.MODELING_AI_BASE_URL,model:'fixture-model',keySource:'environment',requestHash:'synthetic-request',responseHash:'synthetic-response'});
 await start();
 const call=async(route,{cookie='',method='GET',body,headers={}}={})=>{
  const response=await fetch(base+route,{method,headers:{cookie,...(body&&!Buffer.isBuffer(body)?{'Content-Type':'application/json'}:{}),...headers},body:body?Buffer.isBuffer(body)?body:JSON.stringify(body):undefined});
  const text=await response.text();let data;try{data=JSON.parse(text);}catch{data=text;}
  return {status:response.status,data,cookie:response.headers.get('set-cookie')?.split(';')[0],headers:response.headers};
 };
 let adminCookie=`auto_r_session=${legacyToken}`;
 const session=await call('/api/auth/session',{cookie:adminCookie});assert.equal(session.data.user.role,'admin');const adminId=session.data.user.id;
 assert.deepEqual((await call('/api/projects',{cookie:adminCookie})).data.projects.map(p=>p.id),[originalProject.id]);
 const password='private test passphrase 2026';
 // Seed accounts directly for workspace-isolation tests; email onboarding is
 // exercised end to end by account-email-integration.test.mjs.
 const register=async name=>{
  try{const {accountStore}=await import('../apps/api/src/repositories/account-repository.mjs');const {passwordHash,normalizeUsername}=await import('../apps/api/src/services/account-security.mjs');
   await accountStore.create({username:normalizeUsername(name),displayName:`Researcher ${name}`,email:'',passwordHash:await passwordHash(password)});
   const result=await call('/api/auth/login',{method:'POST',body:{username:name,password}});return {...result,status:result.status===200?201:result.status};
  }catch(e){if(e.status)return {status:e.status,data:{code:e.code}};throw e;}
 };
 const [alice,bob]=await Promise.all([register('alice'),register('bob')]);assert.equal(alice.status,201);assert.equal(bob.status,201);
 assert.equal(alice.data.user.role,'researcher');assert.equal('passwordHash'in alice.data.user,false);
 let aliceCookie=alice.cookie,bobCookie=bob.cookie;
 const duplicate=await Promise.all([register('CONCURRENT'),register('concurrent')]);assert.deepEqual(duplicate.map(r=>r.status).sort(),[201,409]);
 const [aProjects,bProjects]=await Promise.all([call('/api/projects',{cookie:aliceCookie}),call('/api/projects',{cookie:bobCookie})]);
 assert.equal(aProjects.status,200,JSON.stringify(aProjects.data));assert.equal(bProjects.status,200,JSON.stringify(bProjects.data));
 assert.deepEqual(aProjects.data.projects,[]);assert.deepEqual(bProjects.data.projects,[]);
 for(const route of ['/api/reset',`/api/reset?projectId=${research.PUBLIC_PROJECT_ID}`]){
  assert.equal((await call(route,{cookie:aliceCookie,method:'POST'})).status,400);
 }
 assert.deepEqual((await call('/api/projects',{cookie:aliceCookie})).data.projects,[]);
 const adminProfiles=await call('/api/agent/model-providers',{cookie:adminCookie});
 const adminProvider=adminProfiles.data.profiles.find(p=>p.modelRef==='fixture-model'&&p.currentDeployment);
 assert.equal(adminProvider.evaluationStatus,'limited');assert.equal(adminProvider.deploymentStatus,'available');
 // Complete per-user API isolation: Alice and Bob never inherit the administrator's Model or Scholarly API keys.
 const modelProfiles=await call('/api/agent/model-providers',{cookie:aliceCookie});
 assert.equal(modelProfiles.data.profiles.some(p=>p.modelRef==='fixture-model'),false);
 assert.deepEqual((await call('/api/agent/model-provider-evaluations',{cookie:aliceCookie})).data.evaluations,[]);
 assert.equal((await call('/api/auth/accounts',{cookie:aliceCookie})).status,403);
 assert.equal((await call('/api/auth/accounts',{cookie:aliceCookie,method:'POST',headers:{Origin:base},body:{username:'blocked_create',displayName:'Blocked',temporaryPassword:'temporary-blocked-123'}})).status,403);
 assert.equal((await call('/api/settings/email-delivery',{cookie:aliceCookie})).status,403);
 assert.equal((await call('/api/settings/email-delivery',{cookie:adminCookie})).status,200);
 const adminCreated=await call('/api/auth/accounts',{cookie:adminCookie,method:'POST',headers:{Origin:base},body:{username:'direct_onboard',displayName:'Direct Researcher',temporaryPassword:'temporary-onboard-2026'}});
 assert.equal(adminCreated.status,201);assert.equal(adminCreated.data.user.mustChangePassword,true);
 const directLogin=await call('/api/auth/login',{method:'POST',body:{username:'direct_onboard',password:'temporary-onboard-2026'}});
 assert.equal(directLogin.status,200);assert.equal(directLogin.data.user.mustChangePassword,true);
 assert.equal((await call('/api/projects',{cookie:directLogin.cookie})).data.code,'PASSWORD_CHANGE_REQUIRED');
 assert.equal((await call('/api/system/storage/open',{cookie:aliceCookie,method:'POST'})).status,403);
 const aliceInitialModel=await call('/api/settings/model-provider',{cookie:aliceCookie});
 assert.equal(aliceInitialModel.status,200);assert.equal(aliceInitialModel.data.keyConfigured,false);assert.equal(aliceInitialModel.data.baseUrl,'');
 const aliceSavedModel=await call('/api/settings/model-provider',{cookie:aliceCookie,method:'POST',headers:{Origin:base},body:{revision:aliceInitialModel.data.revision,baseUrl:'https://alice-own.invalid/v1',model:'alice-model',apiKey:'alice-secret-key'}});
 assert.equal(aliceSavedModel.status,200);assert.equal(aliceSavedModel.data.keyConfigured,true);assert.equal(aliceSavedModel.data.baseUrl,'https://alice-own.invalid/v1');
 const aliceInitialScholar=await call('/api/settings/scholarly-apis',{cookie:aliceCookie});
 assert.equal(aliceInitialScholar.status,200);assert.equal(aliceInitialScholar.data.googleScholar.configured,false);
 const aliceSavedScholar=await call('/api/settings/scholarly-apis',{cookie:aliceCookie,method:'POST',headers:{Origin:base},body:{revision:aliceInitialScholar.data.revision,googleScholarApiKey:'alice-serp-key',openAlexApiKey:'alice-oa-key',unpaywallEmail:'alice@lab.invalid'}});
 assert.equal(aliceSavedScholar.status,200);assert.equal(aliceSavedScholar.data.googleScholar.configured,true);assert.equal(aliceSavedScholar.data.openAlex.configured,true);assert.equal(aliceSavedScholar.data.unpaywall.configured,true);
 const bobModel=await call('/api/settings/model-provider',{cookie:bobCookie});
 assert.equal(bobModel.status,200);assert.equal(bobModel.data.keyConfigured,false);assert.equal(bobModel.data.baseUrl,'');
 const bobScholar=await call('/api/settings/scholarly-apis',{cookie:bobCookie});
 assert.equal(bobScholar.status,200);assert.equal(bobScholar.data.googleScholar.configured,false);assert.equal(bobScholar.data.openAlex.configured,false);assert.equal(bobScholar.data.unpaywall.configured,false);
 const adminModelAfterAlice=await call('/api/settings/model-provider',{cookie:adminCookie});
 assert.equal(adminModelAfterAlice.data.baseUrl,'https://account-test.invalid/v1');
 const a=await call('/api/projects',{cookie:aliceCookie,method:'POST',body:{name:'Alice private project'}});
 assert.equal(a.status,201,JSON.stringify(a.data));const aId=a.data.project.id;
 const b=await call('/api/projects',{cookie:bobCookie,method:'POST',body:{name:'Bob private project'}});assert.equal(b.status,201);const bId=b.data.project.id;
 const pdf=smallPdf();const upload=await call(`/api/projects/${aId}/literature?filename=private.pdf&title=Private%20literature`,{cookie:aliceCookie,method:'POST',headers:{'Content-Type':'application/pdf'},body:pdf});
 assert.equal(upload.status,201,JSON.stringify(upload.data));
 const schemas=(await db.query('SELECT id,workspace_schema FROM public.user_accounts')).rows;
 const aSchema=schemas.find(u=>u.id===alice.data.user.id).workspace_schema,bSchema=schemas.find(u=>u.id===bob.data.user.id).workspace_schema;
 const document=(await db.query(`SELECT * FROM "${aSchema}".literature_documents`)).rows[0];assert.ok(document);
 const ownedFile=await call(`/api/projects/${aId}/literature/${document.id}/file`,{cookie:aliceCookie});assert.equal(ownedFile.status,200);
 assert.equal(ownedFile.data,pdf.toString());
 const paths=[`/api/projects/${aId}/literature`, `/api/projects/${aId}/literature/${document.id}/file`, `/api/projects/${aId}/research-automations`, `/api/projects/${aId}/chat/sessions`, `/api/projects/${aId}/research-report`, `/api/projects/${originalProject.id}/literature`];
 for(const url of paths){const r=await call(url,{cookie:bobCookie});assert.ok(r.status>=400,`${url}: ${r.status}`);assert.ok(!JSON.stringify(r.data).includes('Private literature'));}
 assert.equal((await call(`/api/projects/${aId}/trash`,{cookie:bobCookie,method:'POST',body:{confirmed:true}})).status>=400,true);
 assert.equal((await call('/api/projects',{cookie:aliceCookie})).data.projects[0].id,aId);
 assert.equal((await call('/api/projects',{cookie:bobCookie})).data.projects[0].id,bId);
 const file=await readFile(path.join(folder,'accounts',aSchema,'uploads',document.storage_path));assert.deepEqual(file,pdf);
 assert.equal((await db.query(`SELECT count(*)::int AS n FROM "${bSchema}".literature_documents`)).rows[0].n,0);
 assert.equal((await db.query(`SELECT count(*)::int AS n FROM public.literature_documents`)).rows[0].n,0);
 const foreignKey=await db.query('SELECT 1 FROM pg_constraint WHERE conname=\'projects_program_id_fkey\' AND connamespace=$1::regnamespace',[aSchema]);assert.equal(foreignKey.rowCount,1);
 const token=await call('/api/mcp/tokens',{cookie:aliceCookie,method:'POST',body:{name:'Alice client',projectIds:[aId]}});assert.equal(token.status,200);
 const rpc={jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'list_projects',arguments:{}}};
 const mcpHeaders={Authorization:`Bearer ${token.data.token}`,Accept:'application/json, text/event-stream'};
 const ownMcp=await call(`/mcp/workspaces/${alice.data.user.id}`,{method:'POST',headers:mcpHeaders,body:rpc});assert.equal(ownMcp.status,200);assert.match(JSON.stringify(ownMcp.data),/Alice private project/);assert.doesNotMatch(JSON.stringify(ownMcp.data),/Bob private project|Original research retained/);
 assert.equal((await call(`/mcp/workspaces/${bob.data.user.id}`,{method:'POST',headers:mcpHeaders,body:rpc})).status,401);
 assert.equal((await call('/mcp',{method:'POST',headers:mcpHeaders,body:rpc})).status,401);
 // Exercise actual background workers and exports with distinct per-account data.
 const queued=await Promise.all([[aliceCookie,aId,'Alice measurements',20],[bobCookie,bId,'Bob measurements',80]].map(async([cookie,id,name,value])=>{
  const dataset=await call(`/api/mcp/projects/${id}/datasets`,{cookie,method:'POST',body:{name,rows:[{group:name,yield:value},{group:name,yield:value+2}]}});assert.equal(dataset.status,200);
  const task=await call(`/api/mcp/projects/${id}/tasks`,{cookie,method:'POST',body:{datasetId:dataset.data.id,kind:'builtin',requestKey:'independent-analysis',parameters:{groupColumn:'group',valueColumn:'yield',unit:'percent'}}});assert.equal(task.status,200);
  return {cookie,id,name,taskId:task.data.id};
 }));
 for(const item of queued){
  let task;for(let attempt=0;attempt<40;attempt++){task=await call(`/api/mcp/projects/${item.id}/tasks/${item.taskId}`,{cookie:item.cookie});if(task.data.status==='completed'||task.data.status==='failed')break;await pause(250);}
  assert.equal(task.data.status,'completed',JSON.stringify(task.data));assert.match(JSON.stringify(task.data),new RegExp(item.name));
  const otherCookie=item.cookie===aliceCookie?bobCookie:aliceCookie;
  assert.equal((await call(`/api/mcp/projects/${item.id}/tasks/${item.taskId}`,{cookie:otherCookie})).status,404);
  const artifacts=await call(`/api/mcp/projects/${item.id}/artifacts`,{cookie:item.cookie});assert.ok(artifacts.data.artifacts.length>0);
  const artifactId=artifacts.data.artifacts[0].id;
  assert.equal((await call(`/api/mcp/projects/${item.id}/artifacts/${artifactId}`,{cookie:otherCookie})).status,404);
 }
 const profile=await call('/api/auth/profile',{cookie:aliceCookie,method:'PATCH',body:{displayName:'Alice updated'}});assert.equal(profile.data.user.displayName,'Alice updated');
 // Administrator recovery invalidates old browser sessions and requires changing the temporary password.
 const temp='temporary test phrase 2026';
 assert.equal((await call(`/api/auth/accounts/${alice.data.user.id}/password`,{cookie:adminCookie,method:'POST',body:{newPassword:temp}})).status,200);
 assert.equal((await call('/api/auth/session',{cookie:aliceCookie})).data.authenticated,false);
 const relog=await call('/api/auth/login',{method:'POST',body:{username:'ALICE',password:temp}});assert.equal(relog.data.user.mustChangePassword,true);aliceCookie=relog.cookie;
 assert.equal((await call('/api/projects',{cookie:aliceCookie})).data.code,'PASSWORD_CHANGE_REQUIRED');
 const changed=await call('/api/auth/password',{cookie:aliceCookie,method:'POST',body:{currentPassword:temp,newPassword:password}});assert.equal(changed.status,200);assert.equal(changed.data.user.mustChangePassword,false);aliceCookie=changed.cookie;
 const stored=(await db.query('SELECT password_hash FROM public.user_accounts WHERE id=$1',[alice.data.user.id])).rows[0].password_hash;assert.equal(await verifyPassword(password,stored),true);assert.ok(!stored.includes(password));
 assert.equal((await call(`/api/auth/accounts/${bob.data.user.id}`,{cookie:adminCookie,method:'PATCH',body:{status:'disabled'}})).status,200);
 assert.equal((await call('/api/projects',{cookie:bobCookie})).status,401);
 assert.equal((await call('/api/auth/login',{method:'POST',body:{username:'bob',password}})).status,401);
 assert.equal((await call(`/api/auth/accounts/${bob.data.user.id}`,{cookie:adminCookie,method:'PATCH',body:{status:'active'}})).status,200);
 bobCookie=(await call('/api/auth/login',{method:'POST',body:{username:'bob',password}})).cookie;
 assert.equal((await call('/api/projects',{cookie:bobCookie})).data.projects[0].id,bId);
 assert.equal((await call(`/api/auth/accounts/${adminId}`,{cookie:adminCookie,method:'PATCH',body:{status:'disabled'}})).data.code,'LAST_ADMIN');
 assert.equal((await call('/api/auth/profile',{cookie:aliceCookie,method:'PATCH',headers:{Origin:'https://elsewhere.test'},body:{displayName:'attacker'}})).status,403);
 await stop();await start();
 assert.equal((await call('/api/auth/session',{cookie:aliceCookie})).data.user.displayName,'Alice updated');
 assert.equal((await call('/api/settings/model-provider',{cookie:aliceCookie})).data.baseUrl,'https://alice-own.invalid/v1');
 assert.equal((await call('/api/settings/scholarly-apis',{cookie:aliceCookie})).data.googleScholar.configured,true);
 assert.equal((await call('/api/settings/model-provider',{cookie:bobCookie})).data.keyConfigured,false);
 assert.equal((await call('/api/projects',{cookie:aliceCookie})).data.projects[0].id,aId);
 assert.deepEqual((await call('/api/projects',{cookie:adminCookie})).data.projects.map(p=>p.id),[originalProject.id]);
 // The original workspace also pauses when its account is disabled by another administrator.
 assert.equal((await call(`/api/auth/accounts/${bob.data.user.id}`,{cookie:adminCookie,method:'PATCH',body:{role:'admin'}})).status,200);
 bobCookie=(await call('/api/auth/login',{method:'POST',body:{username:'bob',password}})).cookie;
 assert.equal((await call(`/api/auth/accounts/${adminId}`,{cookie:bobCookie,method:'PATCH',body:{status:'disabled'}})).status,200);
 assert.equal((await call('/api/projects',{cookie:adminCookie})).status,401);
 assert.equal((await call(`/api/auth/accounts/${adminId}`,{cookie:bobCookie,method:'PATCH',body:{status:'active'}})).status,200);
 adminCookie=(await call('/api/auth/login',{method:'POST',body:{username:credential.username,password:administratorPassword}})).cookie;
 const demotions=await Promise.all([
  call(`/api/auth/accounts/${adminId}`,{cookie:adminCookie,method:'PATCH',body:{role:'researcher'}}),
  call(`/api/auth/accounts/${bob.data.user.id}`,{cookie:bobCookie,method:'PATCH',body:{role:'researcher'}})
 ]);
 assert.deepEqual(demotions.map(r=>r.status).sort(),[200,409]);
 if(demotions[0].status===200){await call(`/api/auth/accounts/${adminId}`,{cookie:bobCookie,method:'PATCH',body:{role:'admin'}});adminCookie=(await call('/api/auth/login',{method:'POST',body:{username:credential.username,password:administratorPassword}})).cookie;}
 assert.equal((await call('/api/projects',{headers:{'x-chemmind-workspace-key':'forged','x-chemmind-user':Buffer.from(JSON.stringify({id:adminId,role:'admin'})).toString('base64url')}})).status,401);
 const rootHtml=await fetch(`${base}/`,{redirect:'manual'});
 assert.equal(rootHtml.status,200);
 assert.match(rootHtml.headers.get('content-type')||'',/text\/html/);
 const legacyRootRedirect=await fetch(`${base}/v2/?programId=PRG-1`,{redirect:'manual'});
 assert.equal(legacyRootRedirect.status,302);
 assert.equal(legacyRootRedirect.headers.get('location'),'/?programId=PRG-1');
 const legacyRouteRedirect=await fetch(`${base}/v2/workspace?projectId=PRJ-1`,{redirect:'manual'});
 assert.equal(legacyRouteRedirect.status,302);
 assert.equal(legacyRouteRedirect.headers.get('location'),'/workspace?projectId=PRJ-1');
 const mcpUiHtml=await fetch(`${base}/mcp?projectId=PRJ-1&view=experiments`,{redirect:'manual'});
 assert.equal(mcpUiHtml.status,200);
 assert.match(mcpUiHtml.headers.get('content-type')||'',/text\/html/);
 await(await import('../apps/api/src/repositories/agent-security-repository.mjs')).revokeSecurityScope({scopeType:'provider',scopeId:adminProvider.profileId,reason:'Synthetic host restriction',researcherConfirmed:true,idempotencyKey:'account-provider-revocation-test'});
 const securityCheck=await promisify(execFile)(process.execPath,['--input-type=module','-e',`import {assertSecurityScopeActive} from './apps/api/src/repositories/agent-security-repository.mjs';import {closeDatabase} from './apps/api/src/repositories/database.mjs';try{await assertSecurityScopeActive({scopeType:'provider',scopeId:process.env.TEST_PROFILE});console.log('allowed');}catch(e){console.log(e.code);}finally{await closeDatabase();}`],{cwd:root,env:{...process.env,AUTO_R_WORKSPACE_SCHEMA:aSchema,TEST_PROFILE:adminProvider.profileId}});
 assert.equal(securityCheck.stdout.trim(),'SECURITY_SCOPE_REVOKED');
 if(process.env.RUN_ACCOUNT_BROWSER_TESTS==='1'){
  const {chromium}=await import('playwright');browser=await chromium.launch({headless:true,channel:'chrome'});
  const context=await browser.newContext({viewport:{width:1440,height:1050}}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));t.after(async()=>{if(!page.isClosed()&&errors.length)console.error('Browser errors:',errors);});
  await register('browser_researcher');await page.goto(`${base}/`);
  await page.getByLabel('Username',{exact:true}).fill('browser_researcher');await page.getByLabel('Password',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.getByRole('button',{name:'Your account',exact:true}).waitFor({timeout:60000});
  assert.equal(await page.getByText('Alice private project',{exact:true}).count(),0);
  const empty=page.getByRole('heading',{name:'No projects yet',exact:true});
  await empty.waitFor();
  const shots=process.env.ACCOUNT_TEST_SCREENSHOTS || path.join(root,'runtime/account-checks');
  await mkdir(shots,{recursive:true});
  await page.screenshot({path:path.join(shots,'empty-workspace.png')});
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.screenshot({path:path.join(shots,'empty-workspace-mobile.png')});
  await page.setViewportSize({width:1440,height:1050});
  assert.equal(await page.getByLabel('Current project',{exact:true}).isDisabled(),true);
  assert.equal(await page.getByText(/public.*sandbox/i).count(),0);
  const staleRequests=[];
  page.on('request',req=>{if(new URL(req.url()).pathname.includes(`/api/projects/${originalProject.id}`))staleRequests.push(req.method());});
  await page.goto(`${base}/workspace?programId=${originalProject.programId}&projectId=${originalProject.id}&sessionId=stale`);
  await empty.waitFor();
  await page.waitForURL(url=>!url.searchParams.has('projectId')&&!url.searchParams.has('sessionId'));
  assert.deepEqual(staleRequests,[]);
  await page.getByRole('main').getByRole('button',{name:'New project'}).click();
  await page.getByLabel('Project name',{exact:true}).fill('My first project');
  await page.getByRole('button',{name:'Create',exact:true}).click();
  await page.waitForURL(url=>url.pathname.endsWith('/workspace')&&url.searchParams.has('projectId'));
  await page.reload();
  await page.locator('select[aria-label="Current project"] option:checked').filter({hasText:'My first project'}).waitFor({state:'attached'});
  assert.equal(await page.locator('select[aria-label="Current project"] option').count(),1);
  await page.getByRole('button',{name:'Your account',exact:true}).click();await page.getByRole('dialog').waitFor();assert.equal(await page.getByRole('button',{name:'Manage accounts',exact:true}).count(),0);
  await page.getByLabel('Display name',{exact:true}).fill('Browser profile updated');await page.getByRole('button',{name:'Save profile',exact:true}).click();await page.getByText('Profile saved.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Close account settings'}).click();await page.getByRole('button',{name:'Sign out',exact:true}).click();
  await page.getByLabel('Username',{exact:true}).fill(credential.username);await page.getByLabel('Password',{exact:true}).fill(administratorPassword);await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('button',{name:'Your account',exact:true}).click();await page.getByRole('button',{name:'Manage accounts',exact:true}).click();await page.getByText('Browser profile updated',{exact:true}).waitFor();
  await page.screenshot({path:path.join(shots,'account-management.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.screenshot({path:path.join(shots,'account-mobile.png'),fullPage:true});
  await page.setViewportSize({width:1440,height:1050});
  const browserRow=page.locator('.account-row').filter({hasText:'browser_researcher'});
  await browserRow.getByRole('button',{name:'Reset password',exact:true}).click();await page.getByLabel('Temporary password',{exact:true}).fill(temp);await page.getByRole('button',{name:'Confirm change',exact:true}).click();await page.getByText('Account updated. Existing sessions for this account have been revoked.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Close account settings'}).click();await page.getByRole('button',{name:'Sign out',exact:true}).click();
  await page.getByLabel('Username',{exact:true}).fill('browser_researcher');await page.getByLabel('Password',{exact:true}).fill(temp);await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('heading',{name:'Choose your own password',exact:true}).waitFor();await page.getByLabel('Current password',{exact:true}).fill(temp);await page.getByLabel('New password',{exact:true}).fill(password);await page.getByLabel('Confirm new password',{exact:true}).fill(password);await page.getByRole('button',{name:'Update password',exact:true}).click();await page.getByRole('button',{name:'Your account',exact:true}).waitFor();
  const otherTab=await page.context().newPage();await otherTab.goto(`${base}/`);await otherTab.getByRole('button',{name:'Your account',exact:true}).waitFor();
  await page.getByRole('button',{name:'Sign out',exact:true}).click();await otherTab.getByRole('heading',{name:'Sign in',exact:true}).waitFor();await otherTab.close();
  await page.setViewportSize({width:390,height:844});await page.getByRole('heading',{name:'Sign in',exact:true}).waitFor();await page.getByRole('button',{name:'中文',exact:true}).click();await page.getByRole('button',{name:'注册账号',exact:true}).click();await page.getByRole('heading',{name:'注册账号',exact:true}).waitFor();await page.screenshot({path:path.join(shots,'registration-zh.png'),fullPage:true});
  assert.deepEqual(errors,[]);
 }
});
