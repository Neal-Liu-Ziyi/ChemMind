import assert from "node:assert/strict";
import test from "node:test";
import { getAuthenticatedUser, handleAuthRequest, rejectUnauthenticated, resetAuthSessionsForTest } from "../src/services/auth-service.mjs";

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
  await handleAuthRequest(req, res, new URL(path, "http://localhost"));
  return { statusCode, headers, body: JSON.parse(output), req };
}

test.beforeEach(() => resetAuthSessionsForTest());

test("local researcher login creates an HttpOnly strict session without returning a password", async () => {
  const response = await call("POST", "/api/auth/login", { username: "researcher1", password: "REDACTED-LEGACY-TEST" });
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.user.username, "researcher1");
  assert.equal(JSON.stringify(response.body).includes("REDACTED-LEGACY-TEST"), false);
  assert.match(response.headers["Set-Cookie"], /^auto_r_session=/);
  assert.match(response.headers["Set-Cookie"], /HttpOnly/);
  assert.match(response.headers["Set-Cookie"], /SameSite=Strict/);
  assert.equal(getAuthenticatedUser(request("GET", "/api/state", null, response.headers["Set-Cookie"].split(";")[0])).username, "researcher1");
});

test("HTTPS reverse proxy login marks the session Cookie Secure", async () => {
  const response = await call(
    "POST",
    "/api/auth/login",
    { username: "researcher1", password: "REDACTED-LEGACY-TEST" },
    "",
    { "x-forwarded-proto": "https" }
  );
  assert.equal(response.statusCode, 200);
  assert.match(response.headers["Set-Cookie"], /; Secure$/);
});

test("invalid credentials fail with the same generic response", async () => {
  const wrongPassword = await call("POST", "/api/auth/login", { username: "researcher1", password: "wrong" });
  const wrongUsername = await call("POST", "/api/auth/login", { username: "unknown", password: "REDACTED-LEGACY-TEST" });
  assert.equal(wrongPassword.statusCode, 401);
  assert.equal(wrongUsername.statusCode, 401);
  assert.equal(wrongPassword.body.error, wrongUsername.body.error);
});

test("logout invalidates the exact session and clears its cookie", async () => {
  const login = await call("POST", "/api/auth/login", { username: "researcher1", password: "REDACTED-LEGACY-TEST" });
  const cookie = login.headers["Set-Cookie"].split(";")[0];
  const logout = await call("POST", "/api/auth/logout", null, cookie);
  assert.equal(logout.statusCode, 200);
  assert.match(logout.headers["Set-Cookie"], /Max-Age=0/);
  assert.equal(getAuthenticatedUser(request("GET", "/api/state", null, cookie)), null);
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
