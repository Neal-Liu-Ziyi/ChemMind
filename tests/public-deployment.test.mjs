import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import test from "node:test";

const deploymentScriptUrl = new URL("../deploy/public/deploy-auto-r-public.sh", import.meta.url);
const deploymentScript = fs.readFileSync(deploymentScriptUrl, "utf8");
const bootstrap = fs.readFileSync(new URL("../deploy/public/auto-r-bootstrap.nginx.conf.template", import.meta.url), "utf8");
const https = fs.readFileSync(new URL("../deploy/public/auto-r.nginx.conf.template", import.meta.url), "utf8");
const ignoreFile = fs.readFileSync(new URL("../.gitignore", import.meta.url), "utf8");
const passwordHelperUrl = new URL("../deploy/public/hash-login-password.mjs", import.meta.url);

test("public deployment is syntax-valid and preserves the HTTPS loopback boundary", () => {
  const syntax = spawnSync("bash", ["-n", deploymentScriptUrl.pathname], { encoding: "utf8" });
  assert.equal(syntax.status, 0, syntax.stderr);
  assert.match(deploymentScript, /AUTO_R_LOGIN_PASSWORD_HASH=\[a-f0-9\]\{64\}/);
  assert.match(deploymentScript, /has_managed_db_admin/);
  assert.match(deploymentScript, /CHEMMIND_PUBLIC_URL=/);
  assert.match(deploymentScript, /AUTO_R_MCP_BROWSER_ORIGINS=/);
  assert.match(deploymentScript, /systemctl --user restart auto-r\.service/);
  assert.match(deploymentScript, /--issue --server letsencrypt/);
  assert.match(deploymentScript, /cd "\$acme_source\/acme\.sh"[\s\S]+\.\/acme\.sh --install/);
  assert.match(deploymentScript, /chmod 644 "\$challenge_probe"/);
  assert.match(deploymentScript, /umask 022[\s\S]+--issue --server letsencrypt/);
  assert.match(deploymentScript, /sudoers\.d\/auto-r-nginx-reload/);
  assert.match(ignoreFile, /^runtime\/tls\/$/m);
  assert.doesNotMatch(deploymentScript, /^AUTO_R_LOGIN_PASSWORD_HASH=['"][^$]/m);
  for (const template of [bootstrap, https]) {
    assert.match(template, /proxy_pass http:\/\/127\.0\.0\.1:4173/);
    assert.match(template, /limit_req zone=auto_r_login burst=5 nodelay/);
    assert.match(template, /limit_req zone=auto_r_mail burst=4 nodelay/);
    assert.match(template, /location = \/api\/auth\/register/);
    assert.match(template, /location = \/api\/auth\/forgot-password/);
    assert.match(template, /client_max_body_size 30m/);
    assert.match(template, /proxy_read_timeout 900s/);
    assert.doesNotMatch(template, /listen[^;]*4173/);
    assert.doesNotMatch(template, /include __AUTO_R_PROXY_INCLUDE__/);
  }
  assert.match(https, /return 301 https:\/\/\$host\$request_uri/);
  assert.match(https, /ssl_protocols TLSv1\.2 TLSv1\.3/);
  assert.match(https, /http2 on/);
  assert.doesNotMatch(https, /listen[^;]*http2/);
  assert.match(https, /Strict-Transport-Security/);
  assert.match(https, /X-Robots-Tag "noindex, nofollow, noarchive"/);
  assert.match(https, /proxy_set_header X-Forwarded-Proto https/);
});

test("missing or malformed deployment targets fail before any host changes", () => {
  for (const [domain,ip,reason] of [
    ["","","DOMAIN"], ["chem.example.org","","IPV4"],
    ["bad/path","192.0.2.1","DOMAIN"], ["chem.example.org","999.0.0.1","IPV4"]
  ]) {
    const result=spawnSync("bash",[deploymentScriptUrl.pathname],{
      env:{PATH:process.env.PATH,AUTO_R_PUBLIC_DOMAIN:domain,AUTO_R_PUBLIC_IPV4:ip},encoding:"utf8"
    });
    assert.notEqual(result.status,0);
    assert.match(result.stderr,new RegExp(`AUTO_R_PUBLIC_${reason}`));
  }
});

test("public deployment password helper accepts strong input and rejects weak input", () => {
  const strong = spawnSync(process.execPath, [passwordHelperUrl.pathname], {
    input: "Abcd1234!efgh5678",
    encoding: "utf8"
  });
  assert.equal(strong.status, 0, strong.stderr);
  assert.match(strong.stdout, /^[a-f0-9]{64}$/);
  const weak = spawnSync(process.execPath, [passwordHelperUrl.pathname], {
    input: "weak",
    encoding: "utf8"
  });
  assert.notEqual(weak.status, 0);
});
