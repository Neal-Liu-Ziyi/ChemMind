import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import crypto from 'node:crypto';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
test('verified registration, binding and password recovery use durable single-use email links',{skip:process.env.RUN_CHAT_DATABASE_TESTS!=='1',timeout:120000},async t=>{
 const dbname=`auto_r_email_test_${Date.now()}`,admin=new pg.Pool({connectionString:process.env.TEST_DATABASE_SERVER_URL||'postgresql://auto_r:auto_r_local@127.0.0.1:54329/postgres'});
 await admin.query(`CREATE DATABASE ${dbname}`);const url=new URL(admin.options.connectionString);url.pathname=`/${dbname}`;process.env.DATABASE_URL=url.href;
 const db=await import('../apps/api/src/repositories/database.mjs');let server,vite,browser;
 t.after(async()=>{await browser?.close();await vite?.close();await new Promise(resolve=>server?server.close(resolve):resolve());await db.closeDatabase();await admin.query(`DROP DATABASE ${dbname} WITH (FORCE)`);await admin.end();});
 for(const name of ['126_persistent_login_sessions.sql','187_user_accounts.sql','188_account_email.sql'])await db.query(await readFile(path.join(root,'apps/api/src/repositories/migrations',name),'utf8'));
 const {accountStore:accounts}=await import('../apps/api/src/repositories/account-repository.mjs');
 const {accountEmailStore:emails}=await import('../apps/api/src/repositories/account-email-repository.mjs');
 const {passwordHash,verifyPassword,digest}=await import('../apps/api/src/services/account-security.mjs');
 const {createAuthService}=await import('../apps/api/src/services/auth-service.mjs');
 const password='An isolated research password 2026',sent=[];let now=Date.now(),deliveryFails=false,configured=true;
 const mailer={ready:()=>configured,assertReady:()=>{if(!configured)throw Object.assign(Error('EMAIL_NOT_CONFIGURED'),{code:'EMAIL_NOT_CONFIGURED',status:503});},send:async message=>{if(deliveryFails)throw Object.assign(Error('EMAIL_DELIVERY_FAILED'),{code:'EMAIL_DELIVERY_FAILED',status:503});sent.push(message);}};
 const service=createAuthService({mailer,clock:()=>now});
 server=createServer(async(req,res)=>{try{await service.handleAuthRequest(req,res,new URL(req.url,'http://localhost'));}catch(e){res.writeHead(500);res.end(JSON.stringify({code:'INTERNAL_ERROR'}));console.error(e);}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`;
 const call=async(route,body, cookie='',method='POST',headers={})=>{const r=await fetch(base+'/api/auth/'+route,{method,headers:{'Content-Type':'application/json',cookie,...headers},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};};
 const login=name=>call('login',{username:name,password});
 const begin=(name,email=`${name}@example.test`)=>call('register',{username:name,displayName:name,email});
 const complete=(message,newPassword=password)=>call(message.purpose==='reset'?'reset-password':'verify-email',{purpose:message.purpose,token:message.token,newPassword});
 const clearLimits=()=>db.query('DELETE FROM public.auth_rate_limits');
 let alice,bob,aliceCookie;
 await t.test('registration does not create accounts or sessions before verification',async()=>{
  const r=await begin('alice',' Alice@Example.TEST ');assert.equal(r.status,202);assert.equal(r.cookie,undefined);assert.equal(await accounts.byUsername('alice'),null);assert.equal((await login('alice')).status,401);
  assert.equal(sent.at(-1).email,'alice@example.test');const token=sent.at(-1).token;
  const row=(await db.query('SELECT * FROM public.account_email_tokens')).rows[0];assert.equal(row.token_hash,digest(token));assert.ok(!JSON.stringify(row).includes(token));assert.ok(!JSON.stringify(row).includes(password));
  assert.equal((await complete(sent.at(-1))).status,200);alice=await accounts.byUsername('alice');assert.equal(alice.emailVerified,true);assert.equal(alice.role,'researcher');assert.equal((await complete(sent.at(-1))).status,400);
  aliceCookie=(await login('alice')).cookie;
 });
 await t.test('case variants and concurrent links cannot create two owners',async()=>{
  const before=sent.length;assert.equal((await begin('another','ALICE@example.test')).status,202);assert.equal(sent.length,before);
  await begin('bob','bob@example.test');const first=sent.at(-1);await begin('bob_two','BOB@example.test');const second=sent.at(-1);
  const results=await Promise.all([complete(first),complete(second)]);assert.equal(results.filter(x=>x.status===200).length,1);assert.equal((await db.query("SELECT count(*)::int AS n FROM public.user_accounts WHERE verified_email='bob@example.test'")).rows[0].n,1);
  bob=await emails.byEmail('bob@example.test');
 });
 await t.test('unverified historical contacts remain usable for login but cannot recover passwords',async()=>{
  const old=await accounts.create({username:'old_user',displayName:'Old researcher',email:'old@example.test',passwordHash:await passwordHash(password)});
  const duplicate=await accounts.create({username:'old_duplicate',displayName:'Old duplicate',email:'old@example.test',passwordHash:await passwordHash(password)});assert.ok(duplicate.id);
  assert.equal((await login('old_user')).status,200);
  const before=sent.length;const unknown=await call('forgot-password',{email:'missing@example.test'}),unverified=await call('forgot-password',{email:'old@example.test'});assert.equal(sent.length,before);assert.deepEqual(unknown.body,unverified.body);
  const cookie=(await login('old_user')).cookie;assert.equal((await call('email',{email:'old@example.test',currentPassword:password},cookie)).status,202);assert.equal((await complete(sent.at(-1))).status,200);assert.equal((await accounts.byId(old.id)).emailVerified,true);
  assert.equal((await call('session',undefined,cookie,'GET')).body.authenticated,false);
 });
 await t.test('profile writes cannot bypass verification and binding requires current password',async()=>{
  assert.equal((await call('profile',{displayName:'Alice',email:'other@example.test'},aliceCookie,'PATCH')).body.code,'EMAIL_VERIFICATION_REQUIRED');
  assert.equal((await call('email',{email:'new@example.test',currentPassword:'wrong'},aliceCookie)).status,400);
  assert.equal((await call('email',{email:'bob@example.test',currentPassword:password},aliceCookie)).body.code,'EMAIL_TAKEN');
  assert.equal((await call('email',{email:'alice-new@example.test',currentPassword:password},aliceCookie)).status,202);
  assert.equal((await accounts.byId(alice.id)).email,'alice@example.test');assert.equal((await complete(sent.at(-1))).status,200);
  assert.equal(await emails.byEmail('alice@example.test'),null);assert.equal((await emails.byEmail('alice-new@example.test')).id,alice.id);
  assert.equal((await call('session',undefined,aliceCookie,'GET')).body.authenticated,false);aliceCookie=(await login('alice')).cookie;
 });
 await clearLimits();
 await t.test('reset is single-use, expires and revokes old sessions',async()=>{
  await call('forgot-password',{email:'ALICE-NEW@example.test'});const expired=sent.at(-1);now+=16*60000;assert.equal((await complete(expired)).body.code,'EMAIL_LINK_INVALID');
  await call('forgot-password',{email:'alice-new@example.test'});const link=sent.at(-1);const result=await complete(link,'A different password 2026');assert.equal(result.status,200);assert.match(result.cookie,/auto_r_session=$/);
  assert.equal((await complete(link)).status,400);assert.equal((await call('session',undefined,aliceCookie,'GET')).body.authenticated,false);assert.equal((await login('alice')).status,401);assert.equal((await call('login',{username:'alice',password:'A different password 2026'})).status,200);
  assert.equal(await verifyPassword('A different password 2026',(await accounts.byId(alice.id)).passwordHash),true);
 });
 await t.test('links reject wrong purposes, concurrent reuse and changed account versions',async()=>{
  await call('forgot-password',{email:'bob@example.test'});const link=sent.at(-1);assert.equal((await call('verify-email',{purpose:'bind',token:link.token})).body.code,'EMAIL_LINK_INVALID');
  const results=await Promise.all([complete(link),complete(link)]);assert.deepEqual(results.map(x=>x.status).sort(),[200,400]);
  await call('forgot-password',{email:'bob@example.test'});const stale=sent.at(-1);await accounts.change(bob.id,bob.id,{passwordHash:await passwordHash(password)});assert.equal((await complete(stale)).body.code,'EMAIL_LINK_INVALID');
  await call('forgot-password',{email:'bob@example.test'});const disabled=sent.at(-1);await db.query("UPDATE public.user_accounts SET status='disabled' WHERE id=$1",[bob.id]);assert.equal((await complete(disabled)).status,400);const count=sent.length;await call('forgot-password',{email:'bob@example.test'});assert.equal(sent.length,count);
 });
 await clearLimits();
 await t.test('mail failure, missing configuration, cross-origin calls and throttling are handled',async()=>{
  deliveryFails=true;assert.equal((await begin('failed')).body.code,'EMAIL_DELIVERY_FAILED');assert.equal(await accounts.byUsername('failed'),null);assert.equal((await db.query("SELECT count(*)::int AS n FROM public.account_email_tokens WHERE email='failed@example.test'")).rows[0].n,0);deliveryFails=false;
  configured=false;assert.equal((await begin('no_config')).body.code,'EMAIL_NOT_CONFIGURED');configured=true;
  assert.equal((await call('forgot-password',{email:'a@example.test'},'','POST',{Origin:'https://other.test'})).status,403);
  for(let i=0;i<4;i++)assert.equal((await call('forgot-password',{email:'rate@example.test'})).status,202);
  assert.equal((await call('forgot-password',{email:'rate@example.test'})).status,429);
 });
 if(process.env.RUN_ACCOUNT_BROWSER_TESTS==='1')await t.test('browser registration, reset and account email settings work at desktop and mobile sizes',async()=>{
  await clearLimits();
  const {createServer:createVite}=await import('vite');vite=await createVite({base:'/',root:path.join(root,'apps/web'),configFile:path.join(root,'apps/web/vite.config.ts'),server:{port:0,host:'127.0.0.1',proxy:{'/api':{target:base,changeOrigin:false}}}});await vite.listen();const web=`http://127.0.0.1:${vite.httpServer.address().port}/test-fixtures/account-email.html`;
  const {chromium}=await import('playwright');browser=await chromium.launch({headless:true,channel:'chrome'});const page=await browser.newPage({viewport:{width:1280,height:960}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(10000);page.on('response',async r=>{if(r.url().includes('/api/auth')&&r.status()>=400)console.error('Browser auth response',r.status(),await r.text());});
  await page.goto(web);await page.getByRole('button',{name:'Create account',exact:true}).click();await page.getByLabel('Display name',{exact:true}).fill('Browser researcher');await page.getByLabel('Username',{exact:true}).fill('browser_user');await page.getByLabel('Email',{exact:true}).fill('browser@example.test');await page.getByRole('button',{name:'Send verification email',exact:true}).click();await page.getByRole('status').waitFor();
  const openLink=async m=>{await page.goto(web+'#'+new URLSearchParams({'account-action':m.purpose,token:m.token}));await page.getByRole('heading',{name:m.purpose==='register'?'Complete registration':m.purpose==='reset'?'Reset password':'Verify email',exact:true}).waitFor();assert.ok(!page.url().includes(m.token));};
  await openLink(sent.at(-1));await page.getByLabel('New password',{exact:true}).fill(password);await page.getByLabel('Confirm password',{exact:true}).fill(password);await page.getByRole('button',{name:'Complete registration',exact:true}).click();await page.getByText('Completed. Please sign in with your password.',{exact:true}).waitFor();await page.getByRole('button',{name:'Back to sign in'}).click();
  await page.getByLabel('Username',{exact:true}).fill('browser_user');await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.getByRole('button',{name:'Your account',exact:true}).click();await page.getByLabel('Email to verify',{exact:true}).fill('browser-new@example.test');await page.getByLabel('Current password for verification',{exact:true}).fill(password);await page.getByRole('button',{name:'Send verification email',exact:true}).click();await page.getByText('Verification email sent. Your current email stays unchanged until you confirm the link.',{exact:true}).waitFor();
  const folder=path.join(root,'runtime/account-email-checks');await mkdir(folder,{recursive:true});await page.screenshot({path:path.join(folder,'email-binding-desktop.png'),fullPage:true});await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.screenshot({path:path.join(folder,'email-binding-mobile.png'),fullPage:true});
  await openLink(sent.at(-1));await page.getByRole('button',{name:'Verify email',exact:true}).click();await page.getByRole('status').waitFor();await page.getByRole('button',{name:'Back to sign in'}).click();await page.getByRole('button',{name:'Forgot password',exact:true}).click();await page.getByLabel('Email',{exact:true}).fill('browser-new@example.test');await page.getByRole('button',{name:'Send reset link',exact:true}).click();await page.getByRole('status').waitFor();await openLink(sent.at(-1));await page.getByLabel('New password',{exact:true}).fill('Browser changed password 2026');await page.getByLabel('Confirm password',{exact:true}).fill('Browser changed password 2026');await page.screenshot({path:path.join(folder,'password-reset-mobile.png'),fullPage:true});await page.getByRole('button',{name:'Reset password',exact:true}).click();await page.getByRole('status').waitFor();
  assert.equal((await call('login',{username:'browser_user',password:'Browser changed password 2026'})).status,200);assert.deepEqual(errors,[]);
 });
});
