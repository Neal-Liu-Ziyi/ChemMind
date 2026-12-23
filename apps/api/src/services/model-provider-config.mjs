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

function anthropicSettings() {
  return {
    baseUrl: String(process.env.ANTHROPIC_AI_BASE_URL || "").trim(),
    model: String(process.env.ANTHROPIC_AI_MODEL || "").trim(),
    environmentKey: String(process.env.ANTHROPIC_AI_API_KEY || "").trim(),
    keychainService: String(process.env.ANTHROPIC_AI_KEYCHAIN_SERVICE || "").trim(),
    keychainAccount: String(process.env.ANTHROPIC_AI_KEYCHAIN_ACCOUNT || "").trim()
  };
}

function chemistryModelSettings() {
  return {
    baseUrl: String(process.env.CHEMISTRY_MODEL_BASE_URL || "").trim(),
    model: String(process.env.CHEMISTRY_MODEL_MODEL || "").trim()
  };
}

export function anthropicAdapterFeatureEnabled() {
  return String(process.env.AUTO_R_ENABLE_ANTHROPIC_ADAPTER || "").toLowerCase() === "true";
}

export function generalModelAdapterFeatureEnabled() {
  return String(process.env.AUTO_R_ENABLE_MODEL_ADAPTER || "").toLowerCase() === "true";
}

export function chemistryModelAdapterFeatureEnabled() {
  return String(process.env.AUTO_R_ENABLE_CHEMISTRY_MODEL_ADAPTER || "").toLowerCase() === "true";
}

async function hasKeychainCredential({ keychainService, keychainAccount }) {
  if (process.env.AUTO_R_WORKSPACE_CHILD === "1" || process.platform !== "darwin" || !keychainService || !keychainAccount) return false;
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
    reachable: null,
    executionEnabled: generalModelAdapterFeatureEnabled()
  };
}

export async function getAnthropicProviderStatus() {
  const settings = anthropicSettings();
  const keySource = settings.environmentKey
    ? "environment"
    : await hasKeychainCredential(settings)
      ? "macos-keychain"
      : null;
  const configured = Boolean(settings.baseUrl && settings.model && keySource);
  return {
    status: configured ? "configured" : "not-configured",
    label: configured ? `${settings.model} configured` : "Anthropic Provider configuration incomplete",
    protocol: "anthropic-messages",
    baseUrl: settings.baseUrl || null,
    model: settings.model || null,
    keySource,
    reachable: null,
    executionEnabled: anthropicAdapterFeatureEnabled()
  };
}

export async function getChemistryModelProviderStatus() {
  const settings = chemistryModelSettings();
  let localOrigin = false;
  try {
    const parsed = new URL(settings.baseUrl);
    localOrigin = parsed.hostname === "127.0.0.1"
      && ["http:", "https:"].includes(parsed.protocol)
      && !parsed.username && !parsed.password && !parsed.search && !parsed.hash;
  } catch {
    localOrigin = false;
  }
  const configured = Boolean(settings.baseUrl && settings.model && localOrigin);
  return {
    status: configured ? "configured" : "not-configured",
    label: configured ? `${settings.model} configured locally` : "Chemistry Model configuration incomplete",
    protocol: "molecular-transformer-http-v1",
    baseUrl: configured ? settings.baseUrl : null,
    model: configured ? settings.model : null,
    keySource: null,
    reachable: null,
    executionEnabled: chemistryModelAdapterFeatureEnabled(),
    localOnly: true
  };
}

export async function loadModelProviderCredential() {
  const settings = providerSettings();
  if (settings.environmentKey) return settings.environmentKey;
  if (process.env.AUTO_R_WORKSPACE_CHILD === "1" || process.platform !== "darwin" || !settings.keychainService || !settings.keychainAccount) {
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

export async function loadAnthropicProviderCredential() {
  const settings = anthropicSettings();
  if (settings.environmentKey) return settings.environmentKey;
  if (process.env.AUTO_R_WORKSPACE_CHILD === "1" || process.platform !== "darwin" || !settings.keychainService || !settings.keychainAccount) {
    throw new Error("Anthropic Provider credential is not configured");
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
    if (!credential) throw new Error("Anthropic Provider credential is empty");
    return credential;
  } catch (error) {
    if (error.message === "Anthropic Provider credential is empty") throw error;
    throw new Error("Anthropic Provider credential is unavailable in macOS Keychain");
  }
}
