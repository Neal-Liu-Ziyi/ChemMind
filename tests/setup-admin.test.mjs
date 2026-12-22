import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { parseEnv } from "node:util";
import { verifyPassword } from "../apps/api/src/services/account-security.mjs";
import { configureAdministrator } from "../scripts/setup-admin.mjs";

const password = "Fixture-only!Test789";
const noPrompt = () => assert.fail("Existing settings must not prompt");

async function fixture(t) {
  const directory = await mkdtemp(path.join(tmpdir(), "chemmind-admin-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = path.join(directory, ".env");
  await writeFile(file, "# retained\nOTHER_SETTING=value\nAUTO_R_LOGIN_USERNAME=\nAUTO_R_LOGIN_PASSWORD_HASH=\n");
  return file;
}

test("first setup retries invalid input, saves only a compatible hash and is repeatable", async t => {
  const file = await fixture(t);
  const answers = ["!", "researcher.1", "weak", "weak", password, "mismatch", password, password];
  const warnings = t.mock.method(console, "error", () => {});
  await configureAdministrator(null, {}, file, (_label, hidden) => {
    assert.equal(Boolean(hidden), answers.length <= 6);
    assert.ok(answers.length);
    return answers.shift();
  });
  assert.equal(answers.length, 0);
  const output = warnings.mock.calls.map(call => call.arguments[0]).join("\n");
  assert.match(output, /Use 3-48 letters/);
  assert.match(output, /Password must contain/);
  assert.match(output, /Passwords do not match/);
  assert.ok(!output.includes(password));
  const saved = await readFile(file, "utf8");
  assert.ok(!saved.includes(password));
  assert.match(saved, /^# retained\nOTHER_SETTING=value\nAUTO_R_LOGIN_USERNAME=researcher\.1\nAUTO_R_LOGIN_PASSWORD_HASH=[a-f0-9]{64}\n$/);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const env = parseEnv(saved);
  assert.equal(await verifyPassword(password, env.AUTO_R_LOGIN_PASSWORD_HASH), true);
  await configureAdministrator(null, env, file, noPrompt);
  assert.equal(await readFile(file, "utf8"), saved);
});

test("database-managed administrators and configured installs do not require new credentials", async t => {
  const file = await fixture(t);
  const before = await readFile(file, "utf8");
  await configureAdministrator({ legacy_credential: false }, {}, file, noPrompt);
  await configureAdministrator({ username: "researcher", legacy_credential: true, must_change_password: false }, {}, file, noPrompt);
  await configureAdministrator(null, { AUTO_R_LOGIN_USERNAME: "researcher", AUTO_R_LOGIN_PASSWORD_HASH: "f".repeat(64) }, file, noPrompt);
  assert.equal(await readFile(file, "utf8"), before);
});

test("missing, inconsistent or stale bootstrap credentials cannot overwrite local settings", async t => {
  const file = await fixture(t);
  const before = await readFile(file, "utf8");
  const row = { username: "researcher", legacy_credential: true, must_change_password: true, password_hash: "f".repeat(64) };
  await assert.rejects(configureAdministrator(null, { AUTO_R_LOGIN_PASSWORD_HASH: "invalid" }, file, noPrompt), /AUTO_R_LOGIN_PASSWORD_HASH/);
  await assert.rejects(configureAdministrator(row, { AUTO_R_LOGIN_USERNAME: "other" }, file, noPrompt), /original username/);
  await assert.rejects(configureAdministrator(row, { AUTO_R_LOGIN_PASSWORD_HASH: row.password_hash }, file, noPrompt), /AUTO_R_LOGIN_PASSWORD_HASH/);
  await assert.rejects(configureAdministrator(null, {}, file, () => { throw new Error("cancelled"); }), /cancelled/);
  assert.equal(await readFile(file, "utf8"), before);
});

test("a required legacy password change retains the original username", async t => {
  const file = await fixture(t);
  t.mock.method(console, "error", () => {});
  const row = { username: "researcher", legacy_credential: true, must_change_password: true, password_hash: "f".repeat(64) };
  await configureAdministrator(row, {}, file, (_label, hidden) => {
    assert.equal(hidden, true);
    return password;
  });
  const env = parseEnv(await readFile(file, "utf8"));
  assert.equal(env.AUTO_R_LOGIN_USERNAME, row.username);
  assert.equal(await verifyPassword(password, env.AUTO_R_LOGIN_PASSWORD_HASH), true);
});
