import assert from "node:assert/strict";
import test from "node:test";
import { authorizeCapabilitySelection, authorizeSkillSelection, capabilityRequestFingerprint, getRolePermissionPolicy, routeCapabilityRequest, routeSkillRequest } from "../src/index.mjs";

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

const skillRequest = {
  ...request,
  capability: "source grounded literature retrieval workflow",
  operation: "search",
  expectedOutput: "bounded Source Spans with citation provenance",
  sideEffectLevel: "draft-only",
  requiredScopes: ["literature:read", "source-span:read"],
  maxCandidates: 1,
  instructionTokenBudget: 600,
  selectedSkillIds: ["literature-retrieval-skill-v1"]
};

const skills = [{
  skillId: "literature-retrieval-skill-v1",
  serverId: "internal",
  name: "Literature retrieval",
  capabilitySummary: "Find exact source spans in approved chemistry literature.",
  instructions: "Search only approved literature and preserve page citations.",
  requiredTools: ["search-literature-v1", "get-source-span-v1"],
  requiredScopes: ["literature:read", "source-span:read"],
  privacyClasses: ["project"],
  compatibility: { agentRoles: ["retrieval-worker"], researchModes: ["reaction-optimization"] },
  sideEffectLevel: "draft-only",
  trustTier: "internal",
  version: "1",
  status: "active",
  instructionHash: "sha256:skill",
  instructionTokenCount: 40,
  permissionDomain: "research-runtime",
  serverTrustTier: "internal",
  serverHealth: "healthy",
  serverStatus: "active",
  latencyClass: "low"
}];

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

test("Evaluated external Tool and Skill candidates remain unavailable until researcher deployment", () => {
  const externalTool = {
    ...candidates[0],
    toolId: "discover-online-literature-v2",
    serverId: "scholarly",
    name: "discover-online-literature-v2",
    capabilitySummary: "Search public scholarly metadata for DOI literature candidates.",
    requiredScopes: ["online-literature:search"],
    privacyClasses: ["public"],
    trustTier: "verified",
    serverTrustTier: "verified",
    deploymentEligible: false
  };
  const externalRequest = {
    ...request,
    capability: "online scholarly literature discovery",
    target: "public scholarly metadata",
    expectedOutput: "DOI metadata candidates",
    requiredScopes: ["online-literature:search"],
    privacyScope: "public"
  };
  const blocked = routeCapabilityRequest({
    request: externalRequest,
    candidates: [externalTool],
    rolePolicy: getRolePermissionPolicy("retrieval-worker"),
    researchMode: "reaction-optimization"
  });
  assert.equal(blocked.status, "rejected");
  assert.ok(blocked.decisions[0].reasonCodes.includes("TOOL_EVALUATION_OR_DEPLOYMENT_REQUIRED"));
  const deployed = routeCapabilityRequest({
    request: externalRequest,
    candidates: [{ ...externalTool, deploymentEligible: true }],
    rolePolicy: getRolePermissionPolicy("retrieval-worker"),
    researchMode: "reaction-optimization"
  });
  assert.equal(deployed.status, "policy-eligible");

  const externalSkill = {
    ...skills[0],
    skillId: "online-literature-discovery-skill-v2",
    name: "Online literature discovery",
    capabilitySummary: "Find DOI scholarly metadata candidates.",
    requiredTools: ["discover-online-literature-v2"],
    requiredScopes: ["online-literature:search"],
    privacyClasses: ["public"],
    trustTier: "verified",
    serverTrustTier: "verified",
    deploymentEligible: false
  };
  const blockedSkill = routeSkillRequest({
    request: { ...skillRequest, ...externalRequest, sideEffectLevel: "draft-only", instructionTokenBudget: 600 },
    candidates: [externalSkill],
    rolePolicy: getRolePermissionPolicy("retrieval-worker"),
    researchMode: "reaction-optimization"
  });
  assert.equal(blockedSkill.status, "rejected");
  assert.ok(blockedSkill.decisions[0].reasonCodes.includes("SKILL_EVALUATION_OR_DEPLOYMENT_REQUIRED"));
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

test("Trusted Skill routing exposes summaries without instruction bodies", () => {
  const routed = routeSkillRequest({
    request: skillRequest,
    candidates: skills,
    rolePolicy: getRolePermissionPolicy("retrieval-worker"),
    researchMode: "reaction-optimization"
  });
  assert.equal(routed.status, "policy-eligible");
  assert.deepEqual(routed.selected.map((skill) => skill.skillId), ["literature-retrieval-skill-v1"]);
  assert.equal(routed.selected[0].instructionsLoaded, false);
  assert.equal("instructions" in routed.selected[0], false);
});

test("Trusted Skill authorization loads only bounded Level 2 instructions", () => {
  const evaluated = authorizeSkillSelection({
    request: skillRequest,
    decisions: [{ skillId: "literature-retrieval-skill-v1", decision: "policy-eligible", rank: 1 }],
    candidates: skills,
    rolePolicy: getRolePermissionPolicy("retrieval-worker"),
    step: {
      workerRole: "retrieval-worker",
      allowedTools: ["search-literature-v1", "get-source-span-v1"],
      allowedSkills: ["literature-retrieval-skill-v1"],
      sideEffectLevel: "draft-only"
    },
    requestedSkillIds: ["literature-retrieval-skill-v1"]
  });
  assert.equal(evaluated[0].authorized, true);
  assert.equal(evaluated[0].loaded, true);
  assert.equal(evaluated[0].loadedDefinition.instructions, skills[0].instructions);
  assert.equal(evaluated[0].instructionHash, "sha256:skill");
});
