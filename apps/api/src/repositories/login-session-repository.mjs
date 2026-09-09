import {query} from './database.mjs';

export const loginSessionStore={
  async create(session,now){
    await query('DELETE FROM login_sessions WHERE expires_at<=$1',[new Date(now)]);
    await query(`INSERT INTO login_sessions(token_hash,username,credential_fingerprint,expires_at,renew_after)
      VALUES($1,$2,$3,$4,$5)`,[session.tokenHash,session.username,session.credentialFingerprint,new Date(session.expiresAt),new Date(session.renewAfter)]);
  },
  async find(tokenHash){
    const row=(await query('SELECT * FROM login_sessions WHERE token_hash=$1',[tokenHash])).rows[0];
    return row?{tokenHash:row.token_hash,username:row.username,credentialFingerprint:row.credential_fingerprint,expiresAt:new Date(row.expires_at).getTime(),renewAfter:new Date(row.renew_after).getTime()}:null;
  },
  async renew(tokenHash,credentialFingerprint,now,expiresAt,renewAfter){
    // UPDATE only: a concurrent logout must never recreate a deleted session.
    const result=await query(`UPDATE login_sessions SET expires_at=$4,renew_after=$5
      WHERE token_hash=$1 AND credential_fingerprint=$2 AND expires_at>$3 RETURNING token_hash`,
    [tokenHash,credentialFingerprint,new Date(now),new Date(expiresAt),new Date(renewAfter)]);
    return result.rowCount===1;
  },
  async remove(tokenHash){await query('DELETE FROM login_sessions WHERE token_hash=$1',[tokenHash]);},
};
