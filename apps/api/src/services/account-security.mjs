import crypto from 'node:crypto';
import {promisify} from 'node:util';
const scrypt=promisify(crypto.scrypt);
export const accountError=(code,status=400)=>Object.assign(new Error(code),{code,status});
export const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
export function legacyCredential(env=process.env,existing=null){
 if(existing&&!existing.legacy_credential)return null;
 const passwordHash=String(env.AUTO_R_LOGIN_PASSWORD_HASH||'').trim().toLowerCase();
 if(existing&&!existing.must_change_password&&!passwordHash)return null;
 const username=String(env.AUTO_R_LOGIN_USERNAME||'').trim()||existing?.username;
 if(!username||!/^[a-f0-9]{64}$/.test(passwordHash)||
    (existing?.must_change_password&&existing.password_hash===passwordHash)){
  throw new Error('Run ./setup.sh or configure AUTO_R_LOGIN_USERNAME and a new AUTO_R_LOGIN_PASSWORD_HASH before starting ChemMind. See docs/local-setup.md#first-administrator');
 }
 if(username!==existing?.username)normalizeUsername(username);
 return {username,passwordHash};
}
export function normalizeUsername(value){
 const name=String(value||'').trim().toLowerCase();
 if(!/^[a-z0-9][a-z0-9_.-]{2,47}$/.test(name))throw accountError('INVALID_USERNAME');
 return name;
}
export function normalizeEmail(value){
 const email=String(value||'').trim().toLowerCase();
 if(email.length>254||/[<>(),;:\"\\]/.test(email)||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw accountError('INVALID_EMAIL');
 return email;
}
export function profileInput(input){
 const displayName=String(input.displayName||'').trim(),email=String(input.email||'').trim();
 if(!displayName||displayName.length>100)throw accountError('INVALID_DISPLAY_NAME');
 if(email.length>254||(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))throw accountError('INVALID_EMAIL');
 return {displayName,email};
}
export async function passwordHash(value){
 if(typeof value!=='string'||value.length<12||value.length>256)throw accountError('PASSWORD_LENGTH');
 const salt=crypto.randomBytes(16).toString('hex');
 return `scrypt:${salt}:${(await scrypt(value,salt,32)).toString('hex')}`;
}
export async function verifyPassword(value,encoded){
 if(typeof value!=='string'||value.length>256)return false;
 const legacy=/^[a-f0-9]{64}$/.test(encoded||'');
 const parts=legacy?['scrypt','auto-r-local-login-v1',encoded]:String(encoded||'').split(':');
 if(parts.length!==3||parts[0]!=='scrypt'||! /^[a-f0-9]{64}$/.test(parts[2]))return false;
 const actual=await scrypt(value,parts[1],32);
 return crypto.timingSafeEqual(actual,Buffer.from(parts[2],'hex'));
}
// Only a digest is stored in session rows. This also invalidates sessions after a role/status change.
export const credentialFingerprint=account=>account.legacyCredential&&account.sessionVersion===1&&/^[a-f0-9]{64}$/.test(account.passwordHash)
 ?digest(`${account.username}:${account.passwordHash}`):digest(`${account.id}:${account.passwordHash}:${account.sessionVersion}`);
export function publicAccount(account){
 if(!account)return null;
 const {id,username,displayName,email,role,status,createdAt,lastLoginAt,mustChangePassword,emailVerified,emailVerifiedAt}=account;
 return {id,username,displayName,email,role,status,createdAt,lastLoginAt,mustChangePassword,emailVerified:!!emailVerified,emailVerifiedAt:emailVerifiedAt||null,passwordChangeReason:mustChangePassword?(account.legacyCredential?'initial-password':'administrator-reset'):null};
}
export function checkRequestOrigin(req){
 if(['GET','HEAD','OPTIONS'].includes(req.method))return;
 if(req.headers['sec-fetch-site']==='cross-site')throw accountError('ORIGIN_NOT_ALLOWED',403);
 const origin=req.headers.origin;
 if(!origin)return; // non-browser clients still need an authenticated cookie
 let parsed;try{parsed=new URL(origin);}catch{throw accountError('ORIGIN_NOT_ALLOWED',403);}
 if(!['http:','https:'].includes(parsed.protocol)||parsed.host!==req.headers.host)throw accountError('ORIGIN_NOT_ALLOWED',403);
}
