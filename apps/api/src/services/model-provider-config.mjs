import { execFile } from "node:child_process";
import { promisify } from "node:util";

const runFile = promisify(execFile);

function providerSettings() {
  return {
    baseUrl: String(process.env.MODELING_AI_BASE_URL || "").trim(),
    model: String(process.env.MODELING_AI_MODEL || "").trim(),
    environmentKey: String(process.env.MODELING_AI_API_KEY || "").trim(),
    keychainService: String(process.env.MODELING_AI_KEYCHAIN_SERVICE || "").trim(),
    keychainAccount: String(process.env.MODELING_AI_KEYCHAIN_ACCOUNT || "").trim()
  };
}

async function hasKeychainCredential({ keychainService, keychainAccount }) {
  if (process.platform !== "darwin" || !keychainService || !keychainAccount) return false;
  try {
    await runFile("security", [
      "find-generic-password",
      "-a",
      keychainAccount,
      "-s",
      keychainService
    ]);
    return true;
  } catch {
    return false;
  }
}

export async function getModelProviderStatus() {
  const settings = providerSettings();
  const keySource = settings.environmentKey
    ? "environment"
    : await hasKeychainCredential(settings)
      ? "macos-keychain"
      : null;
  const configured = Boolean(settings.baseUrl && settings.model && keySource);
  return {
    status: configured ? "configured" : "not-configured",
    label: configured ? `${settings.model} configured` : "Provider configuration incomplete",
    protocol: "openai-compatible",
    baseUrl: settings.baseUrl || null,
    model: settings.model || null,
    keySource,
    reachable: null
  };
}

export async function loadModelProviderCredential() {
  const settings = providerSettings();
  if (settings.environmentKey) return settings.environmentKey;
  if (process.platform !== "darwin" || !settings.keychainService || !settings.keychainAccount) {
    throw new Error("Model Provider credential is not configured");
  }
  try {
    const { stdout } = await runFile("security", [
      "find-generic-password",
      "-a",
      settings.keychainAccount,
      "-s",
      settings.keychainService,
      "-w"
    ]);
    const credential = stdout.trim();
    if (!credential) throw new Error("Model Provider credential is empty");
    return credential;
  } catch (error) {
    if (error.message === "Model Provider credential is empty") throw error;
    throw new Error("Model Provider credential is unavailable in macOS Keychain");
  }
}
