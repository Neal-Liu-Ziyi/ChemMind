import {query} from './database.mjs';

export const loginSessionStore={
  async create(session,now){
    await query('DELETE FROM public.login_sessions WHERE expires_at<=$1',[new Date(now)]);
    await query(`INSERT INTO public.login_sessions(token_hash,username,credential_fingerprint,expires_at,renew_after,user_id)
      VALUES($1,$2,$3,$4,$5,$6)`,[session.tokenHash,session.username,session.credentialFingerprint,new Date(session.expiresAt),new Date(session.renewAfter),session.userId]);
  },
  async find(tokenHash){
    const row=(await query('SELECT * FROM public.login_sessions WHERE token_hash=$1',[tokenHash])).rows[0];
    return row?{tokenHash:row.token_hash,userId:row.user_id,username:row.username,credentialFingerprint:row.credential_fingerprint,expiresAt:new Date(row.expires_at).getTime(),renewAfter:new Date(row.renew_after).getTime()}:null;
  },
  async renew(tokenHash,credentialFingerprint,now,expiresAt,renewAfter){
    // UPDATE only: a concurrent logout must never recreate a deleted session.
    const result=await query(`UPDATE public.login_sessions SET expires_at=$4,renew_after=$5
      WHERE token_hash=$1 AND credential_fingerprint=$2 AND expires_at>$3 RETURNING token_hash`,
    [tokenHash,credentialFingerprint,new Date(now),new Date(expiresAt),new Date(renewAfter)]);
    return result.rowCount===1;
  },
  async remove(tokenHash){await query('DELETE FROM public.login_sessions WHERE token_hash=$1',[tokenHash]);},
};
