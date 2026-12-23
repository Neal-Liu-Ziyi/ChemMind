import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { CredentialReferenceResolver, ResourceSecurityError, validateCredentialReference } from "@auto-r/agent";
import { assertSecurityScopeActive } from "../repositories/agent-security-repository.mjs";

const runFile = promisify(execFile);

function credentialAccount(reference) {
  const normalized = validateCredentialReference(reference);
  return normalized.slice("vault://".length);
}

function credentialAccounts(reference) {
  const account = credentialAccount(reference);
  // One exact migration alias for the Google Scholar credential created before
  // vault references required namespace/account form.
  return account === "serpapi/google-scholar"
    ? [account, "serpapi-google-scholar"]
    : [account];
}

const ALLOWED_ENV_REFERENCES = new Set([
  "vault://serpapi/google-scholar",
  "vault://openalex/api-key",
  "vault://unpaywall/contact-email"
]);

function defaultEnvironmentCredentials() {
  return {
    "vault://serpapi/google-scholar": process.env.SCHOLARLY_GOOGLE_SCHOLAR_API_KEY,
    "vault://openalex/api-key": process.env.SCHOLARLY_OPENALEX_API_KEY,
    "vault://unpaywall/contact-email": process.env.SCHOLARLY_UNPAYWALL_EMAIL
  };
}

export function createToolCredentialResolver(dependencies = {}) {
  const execute = dependencies.runFile || runFile;
  const platform = dependencies.platform || process.platform;
  const environmentCredentials = dependencies.environmentCredentials || defaultEnvironmentCredentials();
  const isolatedChild = process.env.AUTO_R_WORKSPACE_CHILD === "1" && !Object.hasOwn(dependencies, "keychainService");
  const service = isolatedChild
    ? ""
    : String(
      dependencies.keychainService
        || process.env.AUTO_R_TOOL_VAULT_KEYCHAIN_SERVICE
        || "AutoResearch-Chemistry Tool Vault"
    ).trim();
  return new CredentialReferenceResolver({
    resolve: async (reference, binding) => {
      await (dependencies.assertScopeActive || assertSecurityScopeActive)({
        scopeType: "credential",
        scopeId: reference,
        binding
      });
      const environmentCredential = ALLOWED_ENV_REFERENCES.has(reference)
        ? String(environmentCredentials[reference] || "").trim()
        : "";
      if (environmentCredential) return environmentCredential;
      if (platform !== "darwin" || !service) {
        throw new ResourceSecurityError(
          "Tool Credential Vault requires macOS Keychain on this deployment",
          "CREDENTIAL_VAULT_UNAVAILABLE"
        );
      }
      for (const account of credentialAccounts(reference)) {
        try {
          const { stdout } = await execute("security", [
            "find-generic-password",
            "-a",
            account,
            "-s",
            service,
            "-w"
          ]);
          const credential = String(stdout || "").trim();
          if (credential) return credential;
        } catch (error) {
          if (error instanceof ResourceSecurityError) throw error;
        }
      }
      throw new ResourceSecurityError(
        "Tool credential is unavailable in the local Keychain Vault",
        "CREDENTIAL_REFERENCE_UNAVAILABLE"
      );
    }
  });
}

export function getToolCredentialVaultStatus(dependencies = {}) {
  const platform = dependencies.platform || process.platform;
  const envMap = dependencies.environmentCredentials || defaultEnvironmentCredentials();
  const environmentCredential = [...ALLOWED_ENV_REFERENCES].some((ref) => Boolean(String(envMap[ref] || "").trim()));
  const isolatedChild = process.env.AUTO_R_WORKSPACE_CHILD === "1" && !Object.hasOwn(dependencies, "keychainService");
  const serviceConfigured = !isolatedChild && Boolean(String(
    dependencies.keychainService
      || process.env.AUTO_R_TOOL_VAULT_KEYCHAIN_SERVICE
      || "AutoResearch-Chemistry Tool Vault"
  ).trim());
  return {
    provider: environmentCredential ? "local-process-environment" : platform === "darwin" ? "macos-keychain" : "unavailable",
    available: Boolean(environmentCredential) || (platform === "darwin" && serviceConfigured),
    referenceScheme: "vault://",
    enumerable: false,
    secretReturnedToAgent: false
  };
}
