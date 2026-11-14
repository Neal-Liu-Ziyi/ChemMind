import crypto from 'node:crypto';
import {auth} from '@modelcontextprotocol/sdk/client/auth.js';
import {query,withTransaction} from '../repositories/database.mjs';
import {seal,unseal,digest,mcpError,allowedUrl} from './mcp-policy.mjs';

export function oauthUrl(value){return allowedUrl(value,{AUTO_R_MCP_ALLOWED_ORIGINS:[process.env.AUTO_R_MCP_ALLOWED_ORIGINS,process.env.AUTO_R_MCP_OAUTH_ALLOWED_ORIGINS].filter(Boolean).join(',')});}
export const oauthFetch=(input,init)=>{oauthUrl(String(input));return fetch(input,{...init,redirect:'error',signal:init?.signal||AbortSignal.timeout(15000)});};
export async function oauthProvider(connection){
 const assertSame=c=>{if(!c||c.endpoint!==connection.endpoint||c.auth_mode!=='oauth')throw mcpError('OAuth 连接配置已变化，请重新授权。',409);};
 const get=async()=>{const c=(await query('SELECT secret,endpoint,auth_mode FROM mcp_connections WHERE id=$1',[connection.id])).rows[0];assertSame(c);return c.secret?JSON.parse(await unseal(c.secret)):{};};
 const save=async(patch)=>withTransaction(async client=>{const c=(await client.query('SELECT secret,endpoint,auth_mode FROM mcp_connections WHERE id=$1 FOR UPDATE',[connection.id])).rows[0];assertSame(c);const old=c.secret?JSON.parse(await unseal(c.secret)):{};await client.query('UPDATE mcp_connections SET secret=$2 WHERE id=$1',[connection.id,await seal(JSON.stringify({...old,...patch}))]);});
 const publicBase=process.env.AUTO_R_MCP_PUBLIC_URL||'http://localhost:4173',redirectUrl=new URL('/api/mcp/oauth/callback',publicBase).href;
 const provider={
  redirectUrl,
  clientMetadata:{client_name:'ChemMind',redirect_uris:[redirectUrl],grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'none'},
  state:async()=>{const state=crypto.randomBytes(32).toString('base64url');await query('UPDATE mcp_connections SET oauth_state=$2 WHERE id=$1',[connection.id,{hash:digest(state),expires:Date.now()+600000}]);return state;},
  clientInformation:async()=>{const saved=(await get()).client;if(saved)return saved;return JSON.parse(process.env.AUTO_R_MCP_OAUTH_CLIENTS||'{}')[connection.endpoint];},
  saveClientInformation:client=>save({client}),tokens:async()=>(await get()).tokens,saveTokens:tokens=>save({tokens}),
  saveCodeVerifier:verifier=>save({verifier}),codeVerifier:async()=>{const v=(await get()).verifier;if(!v)throw mcpError('OAuth 授权会话已失效。');return v;},
  redirectToAuthorization:async url=>{oauthUrl(url.href);await query("UPDATE mcp_connections SET oauth_state=oauth_state||$2::jsonb,status='authorization-required' WHERE id=$1",[connection.id,{url:url.href}]);},
  invalidateCredentials:async scope=>{await save(scope==='all'?{client:null,tokens:null,verifier:null}:scope==='client'?{client:null}:scope==='tokens'?{tokens:null}:scope==='verifier'?{verifier:null}:{});}
 };
 return provider;
}
export async function finishOAuth(state,code){
 if(!/^[\w-]{43}$/.test(state||'')||typeof code!=='string'||!code||code.length>8000)throw mcpError('OAuth 回调无效。');
 const c=await withTransaction(async client=>{const row=(await client.query("SELECT * FROM mcp_connections WHERE auth_mode='oauth' AND oauth_state->>'hash'=$1 FOR UPDATE",[digest(state)])).rows[0];if(!row||row.oauth_state.expires<Date.now())throw mcpError('OAuth 授权已过期或已使用。');await client.query('UPDATE mcp_connections SET oauth_state=NULL WHERE id=$1',[row.id]);return row;});
 const result=await auth(await oauthProvider(c),{serverUrl:new URL(c.endpoint),authorizationCode:code,fetchFn:oauthFetch});if(result!=='AUTHORIZED')throw mcpError('OAuth 授权尚未完成。');await query("UPDATE mcp_connections SET status='authorized',error=NULL WHERE id=$1",[c.id]);return c.id;
}
