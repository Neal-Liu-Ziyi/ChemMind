import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import test from "node:test";

const startScript = fs.readFileSync(new URL("../start-auto-r.sh", import.meta.url), "utf8");
const ignoreFile = fs.readFileSync(new URL("../.gitignore", import.meta.url), "utf8");

test("startup credential fallback is syntax-valid, local-only, and ignored by Git", () => {
  const syntax = spawnSync("bash", ["-n", new URL("../start-auto-r.sh", import.meta.url).pathname], { encoding: "utf8" });
  assert.equal(syntax.status, 0, syntax.stderr);
  assert.match(startScript, /has_keychain_credential/);
  assert.match(startScript, /MODEL(?:ING)?_AI_API_KEY/);
  assert.match(startScript, /SCHOLARLY_GOOGLE_SCHOLAR_API_KEY/);
  assert.match(startScript, /google_scholar_key\.txt/);
  assert.match(startScript, /googla_scholar_key\.txt/);
  assert.match(startScript, /chmod 600/);
  assert.match(startScript, /-L "\$file_path"/);
  assert.doesNotMatch(startScript, /echo[^\n]*LOCAL_CREDENTIAL_VALUE/);
  assert.match(startScript, /curl -fsS "http:\/\/127\.0\.0\.1:\$PORT\/api\/auth\/session"/);
  assert.doesNotMatch(startScript, /curl -fsS "http:\/\/127\.0\.0\.1:\$PORT\/api\/state"/);
  assert.match(startScript, /for _ in \{1\.\.120\}/);
  const startupLoop = startScript.slice(startScript.indexOf("for _ in {1..120}"));
  assert.ok(startupLoop.indexOf('kill -0 "$new_pid"') < startupLoop.indexOf('curl -fsS "http://127.0.0.1:$PORT/api/auth/session"'));
  assert.match(startupLoop, /listener_pid=.*lsof -tiTCP:/);
  assert.match(startupLoop, /"\$listener_pid" == "\$new_pid"/);
  for (const filename of ["openai_key.txt", "google_scholar_key.txt", "googla_scholar_key.txt"]) {
    assert.match(ignoreFile, new RegExp(`^${filename.replace(".", "\\.")}$`, "m"));
  }
});
