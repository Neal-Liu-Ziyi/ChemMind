import assert from "node:assert/strict";
import { mkdtemp, mkdir, symlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  CapabilityTokenService,
  LocalSandboxProvider,
  ResourceSecurityError,
  assertCapabilityRequest,
  authorizeNetworkEgress
} from "../src/index.mjs";

class MemoryTokenStore {
  records = new Map();
  async insert(record) { this.records.set(record.tokenId, { ...record }); }
  async get(tokenId) { return this.records.get(tokenId) || null; }
  async expire(tokenId) { this.records.get(tokenId).status = "expired"; }
  async revoke(tokenId, reason) { Object.assign(this.records.get(tokenId), { status: "revoked", revocationReason: reason }); }
}

test("Role Permission Matrix denies unknown tools, scopes, and side effects", () => {
  assert.doesNotThrow(() => assertCapabilityRequest({
    roleId: "retrieval-worker",
    toolId: "search-literature",
    scopes: ["literature:read"],
    sideEffectLevel: "read-only"
  }));
  assert.throws(() => assertCapabilityRequest({
    roleId: "retrieval-worker",
    toolId: "delete-project",
    scopes: ["project:delete"],
    sideEffectLevel: "researcher-confirmed"
  }), (error) => error.code === "TOOL_NOT_ALLOWED");
});

test("Local Sandbox rejects traversal, absolute paths, symlinks, file types, and quotas", async (t) => {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), "auto-r-sandbox-test-"));
  const provider = new LocalSandboxProvider({ rootDir, defaultQuota: {
    maxFileBytes: 30,
    maxTotalBytes: 50,
    maxFiles: 3
  } });
  const sandbox = await provider.provision({
    runId: "RUN-001",
    agentId: "retrieval-001",
    projectId: "PRJ-001",
    roleId: "retrieval-worker",
    inputRefs: ["LIT-001"]
  });
  t.after(() => provider.destroy(sandbox));
  assert.equal((await provider.readInputManifest(sandbox)).hostAccess, false);
  await assert.rejects(provider.resolvePath(sandbox, "scratch", "../secret.txt"),
    (error) => error.code === "UNSAFE_PATH");
  await assert.rejects(provider.resolvePath(sandbox, "scratch", "/tmp/secret.txt"),
    (error) => error.code === "UNSAFE_PATH");
  await assert.rejects(provider.writeFile(sandbox, "inputs", "write.txt", "blocked"),
    (error) => error.code === "READ_ONLY_AREA");
  await assert.rejects(provider.writeFile(sandbox, "scratch", "script.sh", "blocked"),
    (error) => error.code === "FILE_TYPE_NOT_ALLOWED");
  await provider.writeFile(sandbox, "scratch", "note.txt", "bounded");
  await assert.rejects(provider.writeFile(sandbox, "scratch", "large.txt", "x".repeat(31)),
    (error) => error.code === "FILE_QUOTA_EXCEEDED");
  await mkdir(path.join(sandbox.root, "scratch", "links"));
  await symlink(os.tmpdir(), path.join(sandbox.root, "scratch", "links", "outside"));
  await assert.rejects(provider.resolvePath(sandbox, "scratch", "links/outside/file.txt"),
    (error) => error.code === "SYMLINK_ESCAPE");
});

test("Network egress is deny-by-default and blocks local/private destinations", () => {
  assert.throws(() => authorizeNetworkEgress({ url: "https://example.com/search", method: "GET" }),
    (error) => error.code === "EGRESS_NOT_ALLOWLISTED");
  assert.throws(() => authorizeNetworkEgress({ url: "http://127.0.0.1/admin", method: "GET" }, [{
    policyId: "bad",
    baseUrl: "http://127.0.0.1",
    pathPrefix: "/",
    methods: ["GET"],
    dataClasses: ["public"]
  }]), (error) => error.code === "EGRESS_DESTINATION_FORBIDDEN");
  assert.equal(authorizeNetworkEgress({
    url: "https://literature.example/search?q=chemistry",
    method: "POST",
    dataClass: "public"
  }, [{
    policyId: "literature-search-v1",
    baseUrl: "https://literature.example",
    pathPrefix: "/search",
    methods: ["POST"],
    dataClasses: ["public"]
  }]).policyId, "literature-search-v1");
});

test("Capability Tokens are hashed, short-lived, bound, non-transferable, and revocable", async () => {
  const store = new MemoryTokenStore();
  let now = new Date("2026-08-27T00:00:00.000Z");
  const service = new CapabilityTokenService({ tokenStore: store, clock: () => now });
  const issued = await service.issue({
    roleId: "retrieval-worker",
    agentId: "retrieval-001",
    runId: "RUN-001",
    projectId: "PRJ-001",
    toolId: "get-source-span",
    scopes: ["source-span:read"],
    sideEffectLevel: "read-only",
    resourceIds: ["SPAN-001"],
    expiresInSeconds: 60
  });
  assert.equal(issued.transferable, false);
  assert.equal(store.records.get(issued.tokenId).tokenHash.includes(issued.token), false);
  const expected = {
    agentId: "retrieval-001",
    runId: "RUN-001",
    projectId: "PRJ-001",
    toolId: "get-source-span",
    sideEffectLevel: "read-only",
    scopes: ["source-span:read"],
    resourceIds: ["SPAN-001"]
  };
  assert.equal((await service.verify(issued.token, expected)).tokenId, issued.tokenId);
  await assert.rejects(service.verify(issued.token, { ...expected, projectId: "PRJ-OTHER" }),
    (error) => error.code === "TOKEN_BINDING_MISMATCH");
  await service.revoke(issued.tokenId, "test revocation");
  await assert.rejects(service.verify(issued.token, expected),
    (error) => error.code === "TOKEN_UNAVAILABLE");
  const expiring = await service.issue({
    roleId: "retrieval-worker",
    agentId: "retrieval-001",
    runId: "RUN-001",
    projectId: "PRJ-001",
    toolId: "get-source-span",
    scopes: ["source-span:read"],
    sideEffectLevel: "read-only",
    resourceIds: ["SPAN-001"],
    expiresInSeconds: 1
  });
  now = new Date("2026-08-27T00:00:02.000Z");
  await assert.rejects(service.verify(expiring.token, expected),
    (error) => error.code === "TOKEN_EXPIRED");
});
