import crypto from "node:crypto";
import {loginSessionStore} from '../repositories/login-session-repository.mjs';

const SESSION_COOKIE = "auto_r_session";
export const SESSION_TTL_MS = 365 * 24 * 60 * 60 * 1000;
const SESSION_RENEW_MS = 24 * 60 * 60 * 1000;
const PASSWORD_SALT = "auto-r-local-login-v1";
const DEFAULT_USERNAME = "researcher1";
const DEFAULT_PASSWORD_HASH = "REDACTED-LEGACY-LOGIN";

function hashPassword(password) {
  return crypto.scryptSync(String(password), PASSWORD_SALT, 32).toString("hex");
}

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function constantEqual(left, right) {
  const digest = (value) => crypto.createHash("sha256").update(String(value)).digest();
  return crypto.timingSafeEqual(digest(left), digest(right));
}

function configuredCredential() {
  const username = String(process.env.AUTO_R_LOGIN_USERNAME || DEFAULT_USERNAME).trim();
  const configuredHash = String(process.env.AUTO_R_LOGIN_PASSWORD_HASH || "").trim().toLowerCase();
  const passwordHash = /^[a-f0-9]{64}$/.test(configuredHash) ? configuredHash : DEFAULT_PASSWORD_HASH;
  return { username, passwordHash };
}

function parseCookies(header = "") {
  return Object.fromEntries(String(header).split(";").map((entry) => {
    const separator = entry.indexOf("=");
    if (separator < 0) return ["", ""];
    try{return [entry.slice(0, separator).trim(), decodeURIComponent(entry.slice(separator + 1).trim())];}catch{return ['', ''];}
  }).filter(([name]) => name));
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 4096) throw new Error("Login request is too large");
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function json(res, status, payload, headers = {}) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store, max-age=0",
    ...headers
  });
  res.end(JSON.stringify(payload));
}

function sessionCookie(token, req) {
  const secure = Boolean(req.socket?.encrypted) || String(req.headers["x-forwarded-proto"] || "").toLowerCase() === "https";
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secure ? "; Secure" : ""}`;
}

function clearSessionCookie(req) {
  const secure = Boolean(req.socket?.encrypted) || String(req.headers["x-forwarded-proto"] || "").toLowerCase() === "https";
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure ? "; Secure" : ""}`;
}

export function createAuthService({store=loginSessionStore,clock=()=>Date.now()}={}) {
async function authenticate(req,now,renew=false) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (!token||! /^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const tokenHash=hashToken(token),session=await store.find(tokenHash);
  if (!session) return null;
  const credential=configuredCredential();
  const fingerprint=hashToken(`${credential.username}:${credential.passwordHash}`);
  if(session.expiresAt<=now||session.username!==credential.username||!constantEqual(session.credentialFingerprint,fingerprint)){
    await store.remove(tokenHash);return null;
  }
  let cookie=null;
  if(renew&&session.renewAfter<=now){
    if(!await store.renew(tokenHash,fingerprint,now,now+SESSION_TTL_MS,now+SESSION_RENEW_MS))return null;
    cookie=sessionCookie(token,req);
  }
  return {user:{username:session.username},cookie};
}

async function getAuthenticatedUser(req,now=clock(),res=null) {
  const authenticated=await authenticate(req,now,!!res);
  if(authenticated?.cookie)res.setHeader('Set-Cookie',authenticated.cookie);
  return authenticated?.user||null;
}

async function handleAuthRequest(req, res, url) {
  if (req.method === "GET" && url.pathname === "/api/auth/session") {
    const authenticated=await authenticate(req,clock(),true);
    return json(res,200,{authenticated:!!authenticated,user:authenticated?.user||null},authenticated?.cookie?{'Set-Cookie':authenticated.cookie}:{});
  }

  if (req.method === "POST" && url.pathname === "/api/auth/login") {
    let input;
    try {
      input = await readJson(req);
    } catch {
      return json(res, 400, { error: "登录请求格式无效。" });
    }
    const username = String(input.username || "").trim();
    const password = String(input.password || "");
    if (!username || !password || username.length > 120 || password.length > 256) {
      return json(res, 401, { error: "用户名或密码不正确。" });
    }
    const credential = configuredCredential();
    const validUsername = constantEqual(username, credential.username);
    const validPassword = constantEqual(hashPassword(password), credential.passwordHash);
    if (!validUsername || !validPassword) {
      return json(res, 401, { error: "用户名或密码不正确。" });
    }
    const token = crypto.randomBytes(32).toString("base64url");
    const now=clock();
    await store.create({tokenHash:hashToken(token),username:credential.username,credentialFingerprint:hashToken(`${credential.username}:${credential.passwordHash}`),expiresAt:now+SESSION_TTL_MS,renewAfter:now+SESSION_RENEW_MS},now);
    return json(res, 200, { authenticated: true, user: { username: credential.username } }, { "Set-Cookie": sessionCookie(token, req) });
  }

  if (req.method === "POST" && url.pathname === "/api/auth/logout") {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (token) await store.remove(hashToken(token));
    return json(res, 200, { authenticated: false, user: null }, { "Set-Cookie": clearSessionCookie(req) });
  }

  return json(res, 404, { error: "Authentication endpoint not found" });
}
return {getAuthenticatedUser,handleAuthRequest};
}

export const {getAuthenticatedUser,handleAuthRequest}=createAuthService();

export function rejectUnauthenticated(res) {
  return json(res, 401, { error: "请先登录后继续。", code: "AUTHENTICATION_REQUIRED" });
}
