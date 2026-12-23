import crypto from 'node:crypto';
import {query,withTransaction} from './database.mjs';
import {accountError,legacyCredential,credentialFingerprint} from '../services/account-security.mjs';
export const mapAccount=row=>row?{id:row.id,username:row.username,displayName:row.display_name,email:row.email,emailVerified:!!row.verified_email,emailVerifiedAt:row.email_verified_at,passwordHash:row.password_hash,role:row.role,status:row.status,workspaceSchema:row.workspace_schema,sessionVersion:row.session_version,legacyCredential:row.legacy_credential,mustChangePassword:row.must_change_password,createdAt:row.created_at,lastLoginAt:row.last_login_at}:null;
const audit=(client,actor,target,action)=>client.query('INSERT INTO public.account_events(actor_id,target_id,action) VALUES($1,$2,$3)',[actor,target,action]);
export async function initializeAccounts(){
 await withTransaction(async client=>{
  await client.query("SELECT pg_advisory_xact_lock(hashtext('chemmind-account-bootstrap'))");
  let row=(await client.query("SELECT * FROM public.user_accounts WHERE workspace_schema='public' FOR UPDATE")).rows[0];
  const credential=legacyCredential(process.env,row);
  if(!credential)return;
  if(!row){
   row=(await client.query(`INSERT INTO public.user_accounts(id,username,display_name,password_hash,role,workspace_schema,legacy_credential,must_change_password)
    VALUES($1,$2,$2,$3,'admin','public',TRUE,FALSE) RETURNING *`,[crypto.randomUUID(),credential.username,credential.passwordHash])).rows[0];
   // Retain already signed-in browsers belonging to the original account.
   await client.query('UPDATE public.login_sessions SET user_id=$1 WHERE user_id IS NULL AND username=$2 AND credential_fingerprint=$3',[row.id,row.username,credentialFingerprint(mapAccount(row))]);
   await audit(client,row.id,row.id,'legacy-account-migrated');
  }else if(row.password_hash!==credential.passwordHash||row.username!==credential.username){
   await client.query('UPDATE public.user_accounts SET username=$2,password_hash=$3,must_change_password=FALSE,session_version=session_version+1,updated_at=NOW() WHERE id=$1',[row.id,credential.username,credential.passwordHash]);
   await client.query('DELETE FROM public.login_sessions WHERE user_id=$1',[row.id]);
  }
 });
}
export const accountStore={
 async byUsername(name){return mapAccount((await query('SELECT * FROM public.user_accounts WHERE lower(username)=lower($1)',[name])).rows[0]);},
 async byId(id){if(!/^[a-f0-9-]{36}$/i.test(id||''))return null;return mapAccount((await query('SELECT * FROM public.user_accounts WHERE id=$1',[id])).rows[0]);},
 async list(){return (await query('SELECT * FROM public.user_accounts ORDER BY created_at,id')).rows.map(mapAccount);},
 async create({username,displayName,email='',passwordHash,role='researcher',mustChangePassword=false,actorId=null}){
  if(!['admin','researcher'].includes(role))throw accountError('INVALID_ACCOUNT_STATUS');
  const id=crypto.randomUUID(),schema=`workspace_${id.replaceAll('-','')}`;
  try{return await withTransaction(async client=>{
   const row=(await client.query('INSERT INTO public.user_accounts(id,username,display_name,email,password_hash,role,workspace_schema,must_change_password) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',[id,username,displayName,email,passwordHash,role,schema,Boolean(mustChangePassword)])).rows[0];
   // Schema identifiers originate exclusively from random UUIDs, never request input.
   await client.query(`CREATE SCHEMA "${schema}"`);
   await audit(client,actorId||id,id,actorId?'admin-created-account':'registered');return mapAccount(row);
  });}catch(e){if(e.code==='23505')throw accountError('USERNAME_TAKEN',409);throw e;}
 },
 async loggedIn(id){await query('UPDATE public.user_accounts SET last_login_at=NOW() WHERE id=$1',[id]);},
 async profile(id,{displayName}){return mapAccount((await query('UPDATE public.user_accounts SET display_name=$2,updated_at=NOW() WHERE id=$1 RETURNING *',[id,displayName])).rows[0]);},
 async change(actorId,targetId,changes,{expectedPasswordHash}={}){
  return withTransaction(async client=>{
   // Serialize changes across admins, including the "last active administrator" check.
   await client.query("SELECT pg_advisory_xact_lock(hashtext('chemmind-account-management'))");
   const actors=(await client.query('SELECT * FROM public.user_accounts WHERE id=ANY($1::uuid[]) FOR UPDATE',[[actorId,targetId]])).rows;
   const actor=actors.find(x=>x.id===actorId),target=actors.find(x=>x.id===targetId);
   if(!actor||actor.status!=='active'||(actorId!==targetId&&actor.role!=='admin')||(('role'in changes||'status'in changes)&&actor.role!=='admin'))throw accountError('ADMIN_REQUIRED',403);
   if(!target)throw accountError('ACCOUNT_NOT_FOUND',404);
   if(expectedPasswordHash&&target.password_hash!==expectedPasswordHash)throw accountError('ACCOUNT_CHANGED',409);
   const role=changes.role??target.role,status=changes.status??target.status;
   if(!['admin','researcher'].includes(role)||!['active','disabled'].includes(status))throw accountError('INVALID_ACCOUNT_STATUS');
   if(target.role==='admin'&&target.status==='active'&&(role!=='admin'||status!=='active')){
    const other=await client.query("SELECT 1 FROM public.user_accounts WHERE role='admin' AND status='active' AND id<>$1",[targetId]);
    if(!other.rowCount)throw accountError('LAST_ADMIN',409);
   }
   const row=(await client.query(`UPDATE public.user_accounts SET role=$2,status=$3,password_hash=COALESCE($4,password_hash),
    legacy_credential=CASE WHEN $4::text IS NULL THEN legacy_credential ELSE FALSE END,
    must_change_password=CASE WHEN $4::text IS NULL THEN must_change_password ELSE $5 END,
    session_version=session_version+1,updated_at=NOW() WHERE id=$1 RETURNING *`,[targetId,role,status,changes.passwordHash||null,!!changes.mustChangePassword])).rows[0];
   await client.query('DELETE FROM public.login_sessions WHERE user_id=$1',[targetId]);
   await audit(client,actorId,targetId,changes.passwordHash?(changes.mustChangePassword?'password-reset':'password-changed'):'permissions-changed');
   return mapAccount(row);
  });
 },
 async consumeLimit(bucket,max,windowMs,now){
  await query('DELETE FROM public.auth_rate_limits WHERE expires_at<$1',[new Date(now)]);
  const r=await query(`INSERT INTO public.auth_rate_limits(bucket,attempts,expires_at) VALUES($1,1,$2)
    ON CONFLICT(bucket) DO UPDATE SET attempts=auth_rate_limits.attempts+1 RETURNING attempts`,[bucket,new Date(now+windowMs)]);
  return r.rows[0].attempts<=max;
 }
};
