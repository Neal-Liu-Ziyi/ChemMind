import assert from "node:assert/strict";
import test from "node:test";
import { authorizeCapabilitySelection, capabilityRequestFingerprint, getRolePermissionPolicy, routeCapabilityRequest } from "../src/index.mjs";

const candidates = [
  {
    toolId: "search-literature-v1",
    serverId: "internal",
    name: "search-literature-v1",
    capabilitySummary: "Search ready Program PDF pages with lexical chemistry literature retrieval.",
    inputSchema: { properties: { query: {}, maxResults: {} } },
    outputSchema: { properties: { results: {} } },
    sideEffectLevel: "read-only",
    requiredScopes: ["literature:read"],
    privacyClasses: ["project"],
    compatibility: { agentRoles: ["retrieval-worker"], researchModes: ["reaction-optimization"] },
    latencyClass: "low",
    trustTier: "internal",
    status: "active",
    version: "1",
    permissionDomain: "research-runtime",
    serverTrustTier: "internal",
    serverHealth: "healthy",
    serverStatus: "active"
  },
  {
    toolId: "unsafe-writer",
    serverId: "external",
    name: "unsafe-writer",
    capabilitySummary: "Write a formal record.",
    inputSchema: {},
    outputSchema: {},
    sideEffectLevel: "high-risk",
    requiredScopes: ["scientific-record:publish"],
    privacyClasses: ["project"],
    compatibility: { agentRoles: ["retrieval-worker"], researchModes: ["reaction-optimization"] },
    latencyClass: "low",
    trustTier: "untrusted",
    status: "active",
    version: "1",
    permissionDomain: "research-runtime",
    serverTrustTier: "untrusted",
    serverHealth: "healthy",
    serverStatus: "active"
  }
];

const request = {
  roleId: "retrieval-worker",
  serverDomain: "research-runtime",
  capability: "search chemistry literature",
  operation: "search",
  target: "approved Program PDF pages",
  requiredInputs: ["query"],
  expectedOutput: "source spans with citations",
  requiredScopes: ["literature:read"],
  sideEffectLevel: "read-only",
  privacyScope: "project",
  latencyClass: "interactive",
  maxCandidates: 2,
  schemaTokenBudget: 500
};

test("Capability Router returns bounded Level 1 candidates after hard policy filters", () => {
  const result = routeCapabilityRequest({
    request,
    candidates,
    rolePolicy: getRolePermissionPolicy("retrieval-worker"),
    researchMode: "reaction-optimization"
  });
  assert.equal(result.status, "policy-eligible");
  assert.deepEqual(result.selected.map((candidate) => candidate.toolId), ["search-literature-v1"]);
  assert.equal(result.selected[0].schemaLoaded, false);
  assert.equal("inputSchema" in result.selected[0], false);
  assert.ok(result.decisions.find((decision) => decision.toolId === "unsafe-writer").reasonCodes.includes("SIDE_EFFECT_MISMATCH"));
  assert.ok(result.decisions.find((decision) => decision.toolId === "unsafe-writer").reasonCodes.includes("TRUST_TIER_NOT_ELIGIBLE"));
  assert.ok(result.decisions.find((decision) => decision.toolId === "unsafe-writer").reasonCodes.includes("TOOL_NOT_ALLOWED_FOR_ROLE"));
});

test("Capability Router records vague and role-ineligible requests as rejected", () => {
  const vague = routeCapabilityRequest({
    request: { ...request, capability: "tool", target: "something", expectedOutput: "data" },
    candidates,
    rolePolicy: getRolePermissionPolicy("retrieval-worker"),
    researchMode: "reaction-optimization"
  });
  assert.equal(vague.status, "rejected");
  assert.deepEqual(vague.reasonCodes, ["CAPABILITY_REQUEST_TOO_VAGUE"]);

  const wrongRole = routeCapabilityRequest({
    request: { ...request, roleId: "chemistry-extractor" },
    candidates,
    rolePolicy: getRolePermissionPolicy("chemistry-extractor"),
    researchMode: "reaction-optimization"
  });
  assert.equal(wrongRole.status, "rejected");
  assert.ok(wrongRole.decisions[0].reasonCodes.includes("ROLE_CANNOT_REQUEST_CAPABILITY"));
});

test("Capability Authorization loads bounded Level 2 Schemas without granting invocation", () => {
  const routed = routeCapabilityRequest({
    request,
    candidates,
    rolePolicy: getRolePermissionPolicy("retrieval-worker"),
    researchMode: "reaction-optimization"
  });
  const results = authorizeCapabilitySelection({
    request: { ...request, selectedCandidateIds: routed.selected.map((candidate) => candidate.toolId) },
    decisions: routed.decisions.map((decision) => ({
      toolId: decision.toolId,
      decision: decision.rank == null ? "rejected" : "policy-eligible",
      rank: decision.rank
    })),
    candidates,
    rolePolicy: getRolePermissionPolicy("retrieval-worker"),
    step: { workerRole: "retrieval-worker", allowedTools: ["search-literature-v1"], sideEffectLevel: "draft-only" },
    requestedToolIds: ["search-literature-v1", "unsafe-writer"]
  });
  assert.equal(results[0].authorized, true);
  assert.equal(results[0].loaded, true);
  assert.match(results[0].inputSchemaHash, /^sha256:/);
  assert.ok(results[0].loadedDefinition.inputSchema);
  assert.equal("credentialRef" in results[0], false);
  assert.equal(results[1].authorized, false);
  assert.ok(results[1].authorizationReasonCodes.includes("TOOL_NOT_ALLOWED_BY_TASK_ENVELOPE"));

  const overBudget = authorizeCapabilitySelection({
    request: { ...request, selectedCandidateIds: ["search-literature-v1"], schemaTokenBudget: 128 },
    decisions: [{ toolId: "search-literature-v1", decision: "policy-eligible", rank: 1 }],
    candidates: [{ ...candidates[0], inputSchema: { payload: "x".repeat(1000) } }],
    rolePolicy: getRolePermissionPolicy("retrieval-worker"),
    step: { workerRole: "retrieval-worker", allowedTools: ["search-literature-v1"], sideEffectLevel: "draft-only" },
    requestedToolIds: ["search-literature-v1"]
  });
  assert.equal(overBudget[0].authorized, true);
  assert.equal(overBudget[0].loaded, false);
  assert.deepEqual(overBudget[0].loadReasonCodes, ["SCHEMA_TOKEN_BUDGET_EXCEEDED"]);
});

test("Capability Request fingerprint ignores idempotency keys for loop control", () => {
  assert.equal(
    capabilityRequestFingerprint({ ...request, idempotencyKey: "one" }),
    capabilityRequestFingerprint({ ...request, idempotencyKey: "two" })
  );
});
