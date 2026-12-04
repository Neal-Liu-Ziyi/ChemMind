import crypto from 'node:crypto';
import {loginSessionStore} from '../repositories/login-session-repository.mjs';
import {accountStore} from '../repositories/account-repository.mjs';
import {accountError,checkRequestOrigin,credentialFingerprint,digest,normalizeUsername,passwordHash,profileInput,publicAccount,verifyPassword,legacyCredential} from './account-security.mjs';

const SESSION_COOKIE='auto_r_session';
export const SESSION_TTL_MS=365*24*60*60*1000;
const SESSION_RENEW_MS=24*60*60*1000;
function parseCookies(header=''){
 return Object.fromEntries(String(header).split(';').flatMap(entry=>{const i=entry.indexOf('=');if(i<0)return [];try{return [[entry.slice(0,i).trim(),decodeURIComponent(entry.slice(i+1).trim())]];}catch{return [];}}));
}
async function readJson(req){
 const chunks=[];let size=0;
 for await(const chunk of req){size+=chunk.length;if(size>8192)throw accountError('REQUEST_TOO_LARGE',413);chunks.push(chunk);}
 try{const value=JSON.parse(Buffer.concat(chunks).toString()||'{}');if(!value||Array.isArray(value)||typeof value!=='object')throw Error();return value;}catch{throw accountError('INVALID_REQUEST');}
}
export function authJson(res,status,payload,headers={}){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, max-age=0',...headers});res.end(JSON.stringify(payload));
}
function sessionCookie(token,req){
 const secure=Boolean(req.socket?.encrypted)||String(req.headers['x-forwarded-proto']||'').toLowerCase()==='https';
 return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${token?Math.floor(SESSION_TTL_MS/1000):0}${secure?'; Secure':''}`;
}
export function createAuthService({store=loginSessionStore,accounts=accountStore,clock=()=>Date.now(),onAccountChange=async()=>{}}={}){
 async function authenticate(req,now,renew=false){
  const token=parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if(!/^[A-Za-z0-9_-]{43}$/.test(token||''))return null;
  const tokenHash=digest(token),session=await store.find(tokenHash);
  if(!session)return null;
  const user=session.userId?await accounts.byId(session.userId):null;
  if(!user||user.status!=='active'||session.expiresAt<=now||session.credentialFingerprint!==credentialFingerprint(user)){
   await store.remove(tokenHash);return null;
  }
  let cookie=null;
  if(renew&&session.renewAfter<=now){
   if(!await store.renew(tokenHash,session.credentialFingerprint,now,now+SESSION_TTL_MS,now+SESSION_RENEW_MS))return null;
   cookie=sessionCookie(token,req);
  }
  return {user,cookie};
 }
 async function getAuthenticatedUser(req,now=clock(),res=null){
  const result=await authenticate(req,now,!!res);if(result?.cookie)res.setHeader('Set-Cookie',result.cookie);return result?.user||null;
 }
 async function signIn(req,res,user,status=200){
  const token=crypto.randomBytes(32).toString('base64url'),now=clock();
  await store.create({tokenHash:digest(token),userId:user.id,username:user.username,credentialFingerprint:credentialFingerprint(user),expiresAt:now+SESSION_TTL_MS,renewAfter:now+SESSION_RENEW_MS},now);
  await accounts.loggedIn(user.id);
  return authJson(res,status,{authenticated:true,user:publicAccount(user)},{'Set-Cookie':sessionCookie(token,req)});
 }
 async function limit(req,action,username=''){
  const ip=req.socket?.remoteAddress||'local';
  const max=action==='register'?8:40,window=action==='register'?3600000:900000;
  if(!await accounts.consumeLimit(digest(`${action}:ip:${ip}`),max,window,clock())||
    username&&!await accounts.consumeLimit(digest(`${action}:name:${username.toLowerCase()}`),15,900000,clock()))throw Object.assign(accountError('RATE_LIMITED',429),{retryAfter:Math.ceil(window/1000)});
 }
 async function handleAuthRequest(req,res,url){
  try{
   checkRequestOrigin(req);
   const route=url.pathname;
   if(req.method==='GET'&&route==='/api/auth/session'){
    const result=await authenticate(req,clock(),true);
    return authJson(res,200,{authenticated:!!result,user:publicAccount(result?.user)},result?.cookie?{'Set-Cookie':result.cookie}:{});
   }
   if(req.method==='POST'&&route==='/api/auth/logout'){
    const token=parseCookies(req.headers.cookie)[SESSION_COOKIE];if(token)await store.remove(digest(token));
    return authJson(res,200,{authenticated:false,user:null},{'Set-Cookie':sessionCookie('',req)});
   }
   if(req.method==='POST'&&route==='/api/auth/login'){
    const input=await readJson(req),username=String(input.username||'').trim();await limit(req,'login',username);
    const user=username.length<=120?await accounts.byUsername(username):null;
    const verified=await verifyPassword(input.password,user?.passwordHash||legacyCredential().passwordHash);
    if(!verified||!user||user.status!=='active')throw accountError('INVALID_CREDENTIALS',401);
    return signIn(req,res,user);
   }
   if(req.method==='POST'&&route==='/api/auth/register'){
    await limit(req,'register');const input=await readJson(req);
    const username=normalizeUsername(input.username),profile=profileInput(input),hash=await passwordHash(input.password);
    const user=await accounts.create({username,...profile,passwordHash:hash});
    return signIn(req,res,user,201);
   }
   const user=await getAuthenticatedUser(req,clock(),res);if(!user)return rejectUnauthenticated(res);
   if(req.method==='PATCH'&&route==='/api/auth/profile'){
    const next=await accounts.profile(user.id,profileInput(await readJson(req)));return authJson(res,200,{user:publicAccount(next)});
   }
   if(req.method==='POST'&&route==='/api/auth/password'){
    await limit(req,'password',user.username);const input=await readJson(req);
    if(!await verifyPassword(input.currentPassword,user.passwordHash))throw accountError('CURRENT_PASSWORD_INCORRECT',400);
    if(await verifyPassword(input.newPassword,user.passwordHash))throw accountError('PASSWORD_UNCHANGED');
    const hash=await passwordHash(input.newPassword);
    const next=await accounts.change(user.id,user.id,{passwordHash:hash,mustChangePassword:false},{expectedPasswordHash:user.passwordHash});
    return signIn(req,res,next);
   }
   if(route.startsWith('/api/auth/accounts')){
    if(user.role!=='admin')throw accountError('ADMIN_REQUIRED',403);
    if(user.mustChangePassword)throw accountError('PASSWORD_CHANGE_REQUIRED',403);
    if(route==='/api/auth/accounts'&&req.method==='GET')return authJson(res,200,{accounts:(await accounts.list()).map(publicAccount)});
    const match=route.match(/^\/api\/auth\/accounts\/([a-f0-9-]{36})(\/password)?$/i);
    if(match&&((!match[2]&&req.method==='PATCH')||(match[2]&&req.method==='POST'))){
     const input=await readJson(req);let changes;
     if(match[2]){await limit(req,'reset',user.username);changes={passwordHash:await passwordHash(input.newPassword),mustChangePassword:true};}
     else{if(!('role'in input)&&!('status'in input))throw accountError('INVALID_REQUEST');changes={...('role'in input?{role:input.role}:{}),...('status'in input?{status:input.status}:{})};}
     const next=await accounts.change(user.id,match[1],changes);await onAccountChange(next);
     return authJson(res,200,{user:publicAccount(next),reauthenticate:next.id===user.id});
    }
   }
   return authJson(res,404,{error:'ENDPOINT_NOT_FOUND',code:'ENDPOINT_NOT_FOUND'});
  }catch(error){
   if(!error.status)throw error;
   return authJson(res,error.status,{error:error.code,code:error.code},error.status===429?{'Retry-After':String(error.retryAfter||900)}:{});
  }
 }
 return {getAuthenticatedUser,handleAuthRequest};
}
export const {getAuthenticatedUser,handleAuthRequest}=createAuthService();
export function rejectUnauthenticated(res){return authJson(res,401,{error:'Please sign in to continue.',code:'AUTHENTICATION_REQUIRED'});}
