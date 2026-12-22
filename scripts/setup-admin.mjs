import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";
import { boundedReadQuery, closeDatabase } from "../apps/api/src/repositories/database.mjs";
import { legacyCredential, normalizeUsername } from "../apps/api/src/services/account-security.mjs";
import { hashLoginPassword } from "../deploy/public/hash-login-password.mjs";

const envPath = fileURLToPath(new URL("../.env", import.meta.url));

async function existingAdministrator() {
  try {
    // The API creates the table and the public-workspace account on first start.
    const { rows } = await boundedReadQuery(`
      SELECT username, legacy_credential, must_change_password,
             CASE WHEN must_change_password AND legacy_credential THEN password_hash END AS password_hash
      FROM public.user_accounts WHERE workspace_schema = 'public'`);
    return rows[0];
  } catch (error) {
    if (error.code === "42P01") return null; // No account migration yet.
    throw new Error("Cannot check the existing administrator. Check PostgreSQL and DATABASE_URL.");
  } finally {
    await closeDatabase();
  }
}

async function prompt(label, hidden = false) {
  if (!process.stdin.isTTY || !process.stderr.isTTY) {
    throw new Error("Run ./setup.sh in a terminal or supply AUTO_R_LOGIN_USERNAME and AUTO_R_LOGIN_PASSWORD_HASH. See docs/local-setup.md#first-administrator.");
  }
  const silent = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const reader = createInterface({
    input: process.stdin, output: hidden ? silent : process.stderr, terminal: true, historySize: 0
  });
  try {
    if (hidden) process.stderr.write(label);
    return await reader.question(hidden ? "" : label);
  } finally {
    reader.close();
    if (hidden) process.stderr.write("\n");
  }
}

async function saveCredential(file, username, hash) {
  const original = await readFile(file, "utf8");
  const retained = original.replace(/^[ \t]*(?:export[ \t]+)?AUTO_R_LOGIN_(?:USERNAME|PASSWORD_HASH)[ \t]*=.*(?:\r?\n|$)/gm, "");
  const temporary = `${file}.setup.${randomUUID()}`;
  try {
    const prefix = retained && !retained.endsWith("\n") ? `${retained}\n` : retained;
    await writeFile(temporary, `${prefix}AUTO_R_LOGIN_USERNAME=${username}\nAUTO_R_LOGIN_PASSWORD_HASH=${hash}\n`,
      { flag: "wx", mode: 0o600 });
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function configureAdministrator(existing, env, file = envPath, ask = prompt) {
  if (existing && !existing.legacy_credential) return "Existing administrator managed by ChemMind; no changes.";
  const configured = env.AUTO_R_LOGIN_USERNAME?.trim();
  const hash = env.AUTO_R_LOGIN_PASSWORD_HASH?.trim();
  if (existing && configured && configured !== existing.username) {
    throw new Error("AUTO_R_LOGIN_USERNAME differs from the existing administrator. Keep the original username.");
  }
  if (hash || (existing && !existing.must_change_password)) {
    legacyCredential(env, existing);
    return "Administrator already configured; no changes.";
  }
  let username = existing?.username || configured;
  if (username) normalizeUsername(username);
  while (!username) {
    const name = (await ask("First administrator username: ")).trim();
    try {
      normalizeUsername(name);
      username = name;
    } catch {
      console.error("Use 3-48 letters, digits, dots, underscores or hyphens, starting with a letter or digit.");
    }
  }
  console.error("Choose 16-256 characters with upper and lower case, a number and a symbol. Input is hidden.");
  for (;;) {
    const password = await ask("New administrator password: ", true);
    if (password !== await ask("Confirm administrator password: ", true)) {
      console.error("Passwords do not match.");
      continue;
    }
    let passwordHash;
    try {
      passwordHash = hashLoginPassword(password);
      legacyCredential({ AUTO_R_LOGIN_USERNAME: username, AUTO_R_LOGIN_PASSWORD_HASH: passwordHash }, existing);
    } catch (error) {
      console.error(error.message);
      continue;
    }
    await saveCredential(file, username, passwordHash);
    return "First administrator configured. Start ChemMind to apply the settings.";
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(await configureAdministrator(await existingAdministrator(), process.env));
  } catch (error) {
    console.error(`Administrator setup failed: ${error.message}`);
    process.exitCode = 1;
  }
}
