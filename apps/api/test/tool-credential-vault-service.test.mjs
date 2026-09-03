import assert from "node:assert/strict";
import test from "node:test";
import { ResourceSecurityError } from "@auto-r/agent";
import {
  createToolCredentialResolver,
  getToolCredentialVaultStatus
} from "../src/services/tool-credential-vault-service.mjs";

test("Tool credential Vault resolves an opaque reference through macOS Keychain without enumeration", async () => {
  const calls = [];
  const resolver = createToolCredentialResolver({
    platform: "darwin",
    keychainService: "Auto R Test Vault",
    assertScopeActive: async (input) => calls.push({ type: "scope", input }),
    runFile: async (command, args) => {
      calls.push({ type: "keychain", command, args });
      return { stdout: "private-value\n" };
    }
  });
  const credential = await resolver.resolve("vault://literature/provider", {
    runId: "RUN-001",
    toolId: "external-literature-v1"
  });
  assert.equal(credential, "private-value");
  assert.equal(calls[0].input.scopeType, "credential");
  assert.deepEqual(calls[1], {
    type: "keychain",
    command: "security",
    args: ["find-generic-password", "-a", "literature/provider", "-s", "Auto R Test Vault", "-w"]
  });
  assert.deepEqual(getToolCredentialVaultStatus({ platform: "darwin", keychainService: "Auto R Test Vault" }), {
    provider: "macos-keychain",
    available: true,
    referenceScheme: "vault://",
    enumerable: false,
    secretReturnedToAgent: false
  });
});

test("Tool credential Vault fails closed before Keychain access when the reference is revoked", async () => {
  let keychainCalled = false;
  const resolver = createToolCredentialResolver({
    platform: "darwin",
    assertScopeActive: async () => {
      throw new ResourceSecurityError("revoked", "SECURITY_SCOPE_REVOKED");
    },
    runFile: async () => {
      keychainCalled = true;
      return { stdout: "never" };
    }
  });
  await assert.rejects(
    resolver.resolve("vault://literature/provider", { runId: "RUN-001" }),
    (error) => error.code === "SECURITY_SCOPE_REVOKED"
  );
  assert.equal(keychainCalled, false);
});

test("Tool credential Vault migrates the exact legacy SerpApi account without exposing the key", async () => {
  const accounts = [];
  const resolver = createToolCredentialResolver({
    platform: "darwin",
    keychainService: "AutoResearch-Chemistry Tool Vault",
    assertScopeActive: async () => {},
    runFile: async (_command, args) => {
      accounts.push(args[2]);
      if (args[2] === "serpapi/google-scholar") throw new Error("not found");
      return { stdout: "legacy-private-value\n" };
    }
  });
  assert.equal(await resolver.resolve("vault://serpapi/google-scholar", { purpose: "test" }), "legacy-private-value");
  assert.deepEqual(accounts, ["serpapi/google-scholar", "serpapi-google-scholar"]);
});

test("Tool credential Vault accepts only the exact process-scoped Google Scholar fallback", async () => {
  let keychainCalled = false;
  const resolver = createToolCredentialResolver({
    platform: "linux",
    environmentCredentials: { "vault://serpapi/google-scholar": "local-file-private-value" },
    assertScopeActive: async () => {},
    runFile: async () => { keychainCalled = true; return { stdout: "never" }; }
  });
  assert.equal(await resolver.resolve("vault://serpapi/google-scholar", { purpose: "test" }), "local-file-private-value");
  assert.equal(keychainCalled, false);
  await assert.rejects(
    resolver.resolve("vault://literature/provider", { purpose: "test" }),
    (error) => error.code === "CREDENTIAL_VAULT_UNAVAILABLE"
  );
  assert.deepEqual(getToolCredentialVaultStatus({
    platform: "linux",
    environmentCredentials: { "vault://serpapi/google-scholar": "local-file-private-value" }
  }), {
    provider: "local-process-environment",
    available: true,
    referenceScheme: "vault://",
    enumerable: false,
    secretReturnedToAgent: false
  });
});
