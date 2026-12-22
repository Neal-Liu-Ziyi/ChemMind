import crypto from 'node:crypto';
import {query,withTransaction} from './database.mjs';
import {accountError} from '../services/account-security.mjs';
import {mapAccount} from './account-repository.mjs';
const invalid=()=>accountError('EMAIL_LINK_INVALID',400);
export const accountEmailStore={
 async byEmail(email){return mapAccount((await query('SELECT * FROM public.user_accounts WHERE lower(verified_email)=$1',[email])).rows[0]);},
 async issue({tokenHash,purpose,user,email,payload={},expiresAt}){
  await withTransaction(async c=>{
   await c.query('DELETE FROM public.account_email_tokens WHERE expires_at<NOW()');
   await c.query('INSERT INTO public.account_email_tokens(token_hash,purpose,user_id,email,session_version,payload,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7)',[tokenHash,purpose,user?.id||null,email,user?.sessionVersion||null,payload,new Date(expiresAt)]);
  });
 },
 async revoke(tokenHash){await query('DELETE FROM public.account_email_tokens WHERE token_hash=$1',[tokenHash]);},
 async complete({tokenHash,purpose,passwordHash,now}){
  try{return await withTransaction(async c=>{
   // Account lock comes first so simultaneous links for one account cannot deadlock.
   const initial=(await c.query('SELECT user_id,email FROM public.account_email_tokens WHERE token_hash=$1',[tokenHash])).rows[0];
   if(!initial)throw invalid();
   await c.query("SELECT pg_advisory_xact_lock(hashtext('account-email:' || $1))",[initial.email]);
   let account=initial.user_id?(await c.query('SELECT * FROM public.user_accounts WHERE id=$1 FOR UPDATE',[initial.user_id])).rows[0]:null;
   const t=(await c.query('SELECT * FROM public.account_email_tokens WHERE token_hash=$1 FOR UPDATE',[tokenHash])).rows[0];
   if(!t||t.purpose!==purpose||new Date(t.expires_at).getTime()<=now)throw invalid();
   if(t.user_id&&(!account||account.status!=='active'||account.session_version!==t.session_version))throw invalid();
   if(purpose==='register'){
    if(!passwordHash)throw invalid();
    const id=crypto.randomUUID(),schema=`workspace_${id.replaceAll('-','')}`;
    account=(await c.query(`INSERT INTO public.user_accounts(id,username,display_name,email,verified_email,email_verified_at,password_hash,workspace_schema)
     VALUES($1,$2,$3,$4,$4,NOW(),$5,$6) RETURNING *`,[id,t.payload.username,t.payload.displayName,t.email,passwordHash,schema])).rows[0];
    await c.query(`CREATE SCHEMA "${schema}"`);
   }else if(purpose==='bind'){
    account=(await c.query('UPDATE public.user_accounts SET email=$2,verified_email=$2,email_verified_at=NOW(),session_version=session_version+1,updated_at=NOW() WHERE id=$1 RETURNING *',[account.id,t.email])).rows[0];
   }else{
    if(!passwordHash||account.verified_email!==t.email)throw invalid();
    account=(await c.query('UPDATE public.user_accounts SET password_hash=$2,legacy_credential=FALSE,must_change_password=FALSE,session_version=session_version+1,updated_at=NOW() WHERE id=$1 RETURNING *',[account.id,passwordHash])).rows[0];
   }
   await c.query('DELETE FROM public.account_email_tokens WHERE token_hash=$1 OR user_id=$2 OR (purpose=\'register\' AND email=$3)',[tokenHash,account.id,t.email]);
   await c.query('DELETE FROM public.login_sessions WHERE user_id=$1',[account.id]);
   await c.query('INSERT INTO public.account_events(actor_id,target_id,action) VALUES($1,$1,$2)',[account.id,`email-${purpose}-completed`]);
   return mapAccount(account);
  });}catch(e){if(e.code==='23505')throw accountError(e.constraint==='user_accounts_verified_email_unique'?'EMAIL_TAKEN':'USERNAME_TAKEN',409);throw e;}
 }
};
