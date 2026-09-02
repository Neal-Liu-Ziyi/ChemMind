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

export function createToolCredentialResolver(dependencies = {}) {
  const execute = dependencies.runFile || runFile;
  const platform = dependencies.platform || process.platform;
  const service = String(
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
  const serviceConfigured = Boolean(String(
    dependencies.keychainService
      || process.env.AUTO_R_TOOL_VAULT_KEYCHAIN_SERVICE
      || "AutoResearch-Chemistry Tool Vault"
  ).trim());
  return {
    provider: platform === "darwin" ? "macos-keychain" : "unavailable",
    available: platform === "darwin" && serviceConfigured,
    referenceScheme: "vault://",
    enumerable: false,
    secretReturnedToAgent: false
  };
}
