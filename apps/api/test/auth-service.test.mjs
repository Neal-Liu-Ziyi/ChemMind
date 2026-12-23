import assert from "node:assert/strict";
import test from "node:test";
import crypto from 'node:crypto';
import {legacyCredential,passwordHash,verifyPassword} from '../src/services/account-security.mjs';
import { createAuthService, clientAddress, rejectUnauthenticated,SESSION_TTL_MS } from "../src/services/auth-service.mjs";

const testPassword=crypto.randomBytes(24).toString('hex');
const testEnv={AUTO_R_LOGIN_USERNAME:'researcher1',AUTO_R_LOGIN_PASSWORD_HASH:crypto.scryptSync(testPassword,'auto-r-local-login-v1',32).toString('hex')};
let service,store,time,accounts;
function memoryStore(){const records=new Map();return {records,async create(value){records.set(value.tokenHash,structuredClone(value));},async find(key){return records.get(key)||null;},async remove(key){records.delete(key);},async renew(key,fingerprint,now,expiresAt,renewAfter){const current=records.get(key);if(!current||current.expiresAt<=now||current.credentialFingerprint!==fingerprint)return false;Object.assign(current,{expiresAt,renewAfter});return true;}};}

function request(method, path, body = null, cookie = "", extraHeaders = {}) {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body));
  return {
    method,
    url: path,
    headers: { cookie, ...extraHeaders },
    socket: {},
    async *[Symbol.asyncIterator]() { if (payload.length) yield payload; }
  };
}

async function call(method, path, body = null, cookie = "", extraHeaders = {}) {
  let statusCode;
  let headers = {};
  let output = "";
  const res = {
    writeHead(status, nextHeaders) { statusCode = status; headers = nextHeaders; },
    end(value = "") { output = String(value); }
  };
  const req = request(method, path, body, cookie, extraHeaders);
  await service.handleAuthRequest(req, res, new URL(path, "http://localhost"));
  return { statusCode, headers, body: JSON.parse(output), req };
}

test.beforeEach(() => {store=memoryStore();time=Date.now();const c=legacyCredential(testEnv);const account={id:crypto.randomUUID(),...c,displayName:c.username,email:'',role:'admin',status:'active',sessionVersion:1,legacyCredential:true};accounts={account,byId:async id=>id===account.id?account:null,byUsername:async name=>name.toLowerCase()===account.username.toLowerCase()?account:null,loggedIn:async()=>{},consumeLimit:async()=>true};service=createAuthService({store,accounts,clock:()=>time});});

test('bootstrap fails closed, requires rotation for old defaults and preserves existing accounts',()=>{
 for(const env of [{},{...testEnv,AUTO_R_LOGIN_USERNAME:''},{...testEnv,AUTO_R_LOGIN_PASSWORD_HASH:'invalid'}]){
  assert.throws(()=>legacyCredential(env),/AUTO_R_LOGIN_PASSWORD_HASH/);
 }
 const row={username:'existing',legacy_credential:true,password_hash:testEnv.AUTO_R_LOGIN_PASSWORD_HASH,must_change_password:true};
 assert.throws(()=>legacyCredential({},row),/AUTO_R_LOGIN_PASSWORD_HASH/);
 assert.throws(()=>legacyCredential(testEnv,row),/AUTO_R_LOGIN_PASSWORD_HASH/);
 assert.equal(legacyCredential({AUTO_R_LOGIN_PASSWORD_HASH:crypto.randomBytes(32).toString('hex')},row).username,row.username);
 assert.equal(legacyCredential({},{...row,must_change_password:false}),null);
 assert.equal(legacyCredential(testEnv,{...row,legacy_credential:false}),null);
});

test("local researcher login creates an HttpOnly strict session without returning a password", async () => {
  const response = await call("POST", "/api/auth/login", { username: "researcher1", password: testPassword });
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.user.username, "researcher1");
  assert.equal(JSON.stringify(response.body).includes(testPassword), false);
  assert.match(response.headers["Set-Cookie"], /^auto_r_session=/);
  assert.match(response.headers["Set-Cookie"], /HttpOnly/);
  assert.match(response.headers["Set-Cookie"], /SameSite=Strict/);
  assert.equal((await service.getAuthenticatedUser(request("GET", "/api/state", null, response.headers["Set-Cookie"].split(";")[0]))).username, "researcher1");
  assert.match(response.headers['Set-Cookie'],/Max-Age=31536000/);
  assert.ok(!JSON.stringify([...store.records.values()]).includes(response.headers['Set-Cookie'].split(';')[0].split('=')[1]));
});

test("HTTPS reverse proxy login marks the session Cookie Secure", async () => {
  const response = await call(
    "POST",
    "/api/auth/login",
    { username: "researcher1", password: testPassword },
    "",
    { "x-forwarded-proto": "https" }
  );
  assert.equal(response.statusCode, 200);
  assert.match(response.headers["Set-Cookie"], /; Secure$/);
});

test("invalid credentials fail with the same generic response", async () => {
  const wrongPassword = await call("POST", "/api/auth/login", { username: "researcher1", password: "wrong" });
  const wrongUsername = await call("POST", "/api/auth/login", { username: "unknown", password: testPassword });
  assert.equal(wrongPassword.statusCode, 401);
  assert.equal(wrongUsername.statusCode, 401);
  assert.equal(wrongPassword.body.error, wrongUsername.body.error);
});

test("logout invalidates the exact session and clears its cookie", async () => {
  const login = await call("POST", "/api/auth/login", { username: "researcher1", password: testPassword });
  const cookie = login.headers["Set-Cookie"].split(";")[0];
  const logout = await call("POST", "/api/auth/logout", null, cookie);
  assert.equal(logout.statusCode, 200);
  assert.match(logout.headers["Set-Cookie"], /Max-Age=0/);
  assert.equal(await service.getAuthenticatedUser(request("GET", "/api/state", null, cookie)), null);
});

test('a fresh authentication service retains login beyond eight hours and renews the browser cookie',async()=>{
  const login=await call('POST','/api/auth/login',{username:'researcher1',password:testPassword});
  const cookie=login.headers['Set-Cookie'].split(';')[0];
  const originalExpiry=[...store.records.values()][0].expiresAt;
  time+=2*24*60*60*1000;
  service=createAuthService({store,accounts,clock:()=>time});
  const result=await call('GET','/api/auth/session',null,cookie);
  assert.equal(result.body.authenticated,true);assert.match(result.headers['Set-Cookie'],/Max-Age=31536000/);
  assert.ok([...store.records.values()][0].expiresAt>originalExpiry);
  const repeat=await call('GET','/api/auth/session',null,cookie);
  assert.equal(repeat.headers['Set-Cookie'],undefined);
});

test('protected API activity renews login and keeps Secure and HttpOnly attributes',async()=>{
  const login=await call('POST','/api/auth/login',{username:'researcher1',password:testPassword});
  const cookie=login.headers['Set-Cookie'].split(';')[0];time+=2*24*60*60*1000;
  const headers={};const res={setHeader:(key,value)=>headers[key]=value};
  assert.ok(await service.getAuthenticatedUser(request('GET','/api/state',null,cookie,{'x-forwarded-proto':'https'}),time,res));
  assert.match(headers['Set-Cookie'],/HttpOnly/);assert.match(headers['Set-Cookie'],/; Secure$/);
});

test('password changes revoke a previously valid persistent session',async()=>{
  const login=await call('POST','/api/auth/login',{username:'researcher1',password:testPassword});
  const cookie=login.headers['Set-Cookie'].split(';')[0];
  accounts.account.passwordHash=await passwordHash('new strong test password');accounts.account.legacyCredential=false;
  assert.equal(await service.getAuthenticatedUser(request('GET','/api/state',null,cookie)),null);
  assert.equal(store.records.size,0);
});

test('long-unused sessions expire and malformed cookies do not crash authentication',async()=>{
  const login=await call('POST','/api/auth/login',{username:'researcher1',password:testPassword});
  time+=SESSION_TTL_MS+1;
  assert.equal(await service.getAuthenticatedUser(request('GET','/api/state',null,login.headers['Set-Cookie'].split(';')[0])),null);
  assert.equal(await service.getAuthenticatedUser(request('GET','/api/state',null,'auto_r_session=%bad%cookie')),null);
});

test('concurrent logout prevents renewal from recreating the session',async()=>{
  const login=await call('POST','/api/auth/login',{username:'researcher1',password:testPassword});
  time+=2*24*60*60*1000;
  const renew=store.renew.bind(store);store.renew=async(...args)=>{store.records.clear();return renew(...args);};
  const result=await call('GET','/api/auth/session',null,login.headers['Set-Cookie'].split(';')[0]);
  assert.equal(result.body.authenticated,false);assert.equal(result.headers['Set-Cookie'],undefined);assert.equal(store.records.size,0);
});

test("protected API rejection is JSON and cache-disabled", () => {
  let statusCode;
  let headers;
  let output;
  rejectUnauthenticated({ writeHead(status, nextHeaders) { statusCode = status; headers = nextHeaders; }, end(value) { output = value; } });
  assert.equal(statusCode, 401);
  assert.equal(headers["Cache-Control"], "no-store, max-age=0");
  assert.equal(JSON.parse(output).code, "AUTHENTICATION_REQUIRED");
});

test('password hashes have independent salts and support the preserved legacy credential',async()=>{
 const a=await passwordHash('long test password'),b=await passwordHash('long test password');
 assert.notEqual(a,b);assert.equal(await verifyPassword('long test password',a),true);assert.equal(await verifyPassword('wrong',a),false);
 await assert.rejects(passwordHash('short'),{code:'PASSWORD_LENGTH'});
});
test('cross-origin sign-in and same-site wrong-origin writes are rejected',async()=>{
 for(const headers of [{'sec-fetch-site':'cross-site'},{origin:'https://other.example',host:'chemmind.example'}]){
  assert.equal((await call('POST','/api/auth/login',{username:'researcher1',password:testPassword},'',headers)).statusCode,403);
 }
});
test('disabled accounts cannot use saved sessions and login attempts can be throttled',async()=>{
 const login=await call('POST','/api/auth/login',{username:'researcher1',password:testPassword});
 accounts.account.status='disabled';
 assert.equal(await service.getAuthenticatedUser(request('GET','/api/state',null,login.headers['Set-Cookie'].split(';')[0])),null);
 assert.equal((await call('POST','/api/auth/login',{username:'researcher1',password:testPassword})).statusCode,401);
 accounts.consumeLimit=async()=>false;
 assert.equal((await call('POST','/api/auth/login',{username:'researcher1',password:testPassword})).statusCode,429);
});

test('temporary-password change cannot be bypassed by submitting the same password',async()=>{
 const login=await call('POST','/api/auth/login',{username:'researcher1',password:testPassword});
 const result=await call('POST','/api/auth/password',{currentPassword:testPassword,newPassword:testPassword},login.headers['Set-Cookie'].split(';')[0]);
 assert.equal(result.statusCode,400);assert.equal(result.body.code,'PASSWORD_UNCHANGED');
});

test('loopback reverse proxy extracts validated X-Real-IP while direct connections ignore spoofed headers',()=>{
 assert.equal(clientAddress({socket:{remoteAddress:'127.0.0.1'},headers:{'x-real-ip':'198.51.100.24'}}),'198.51.100.24');
 assert.equal(clientAddress({socket:{remoteAddress:'::ffff:127.0.0.1'},headers:{'x-real-ip':'2001:db8::9'}}),'2001:db8::9');
 assert.equal(clientAddress({socket:{remoteAddress:'127.0.0.1'},headers:{'x-real-ip':'not-an-ip'}}),'127.0.0.1');
 assert.equal(clientAddress({socket:{remoteAddress:'203.0.113.50'},headers:{'x-real-ip':'198.51.100.24'}}),'203.0.113.50');
});

test('administrators can create isolated accounts directly with temporary passwords while non-admins are rejected',async()=>{
 const createdRecords=[];
 let notifiedUser=null;
 accounts.create=async input=>{
  const user={id:crypto.randomUUID(),username:input.username,displayName:input.displayName,email:input.email||'',passwordHash:input.passwordHash,role:input.role,status:'active',workspaceSchema:`workspace_${crypto.randomUUID().replaceAll('-','')}`,sessionVersion:1,legacyCredential:false,mustChangePassword:input.mustChangePassword,createdAt:new Date(time).toISOString(),lastLoginAt:null};
  createdRecords.push(user);
  return user;
 };
 service=createAuthService({store,accounts,clock:()=>time,onAccountChange:async u=>{notifiedUser=u;}});
 const login=await call('POST','/api/auth/login',{username:'researcher1',password:testPassword});
 const adminCookie=login.headers['Set-Cookie'].split(';')[0];

 const created=await call('POST','/api/auth/accounts',{username:'Neal',displayName:'Neal',role:'researcher',temporaryPassword:'temporary-neal-pass-123'},adminCookie);
 assert.equal(created.statusCode,201);
 assert.equal(created.body.user.username,'neal');
 assert.equal(created.body.user.role,'researcher');
 assert.equal(created.body.user.mustChangePassword,true);
 assert.equal('passwordHash' in created.body.user,false);
 assert.equal(notifiedUser?.username,'neal');
 assert.equal(await verifyPassword('temporary-neal-pass-123',createdRecords[0].passwordHash),true);

 accounts.account.role='researcher';
 const denied=await call('POST','/api/auth/accounts',{username:'other',displayName:'Other',temporaryPassword:'temporary-other-pass-123'},adminCookie);
 assert.equal(denied.statusCode,403);
 assert.equal(denied.body.code,'ADMIN_REQUIRED');
});
