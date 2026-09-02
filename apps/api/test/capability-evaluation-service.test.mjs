import assert from "node:assert/strict";
import test from "node:test";
import {
  createCapabilityEvaluationCase,
  createCapabilityEvaluationSet,
  decideCapabilityDeployment,
  decideCapabilityFallback,
  evaluateAndActivateEnhancedScholarlySearch,
  executeCapabilityEvaluationCase
} from "../src/services/capability-evaluation-service.mjs";

test("Enhanced scholarly activation runs canonical v3 Tool/Skill Sets from the Research Workspace gate", async () => {
  const createdCases = [];
  const deployed = [];
  const initialStatus = { onlineLiterature: { providers: [{ id: "google-scholar", configured: true }] }, resources: [
    { resourceType: "tool", resourceId: "discover-online-literature-v3", resourceVersion: "1", resourceHash: "sha256:tool-v3", deployed: false },
    { resourceType: "skill", resourceId: "online-literature-discovery-skill-v3", resourceVersion: "3", resourceHash: "sha256:skill-v3", deployed: false }
  ] };
  const result = await evaluateAndActivateEnhancedScholarlySearch({ reason: "Enable the reviewed enhanced scholarly providers.", idempotencyKey: "enhanced-search-activation-1", researcherConfirmed: true }, {
    getStatus: async () => initialStatus,
    createCase: async (input) => { const evaluationCase = { id: `CASE-${createdCases.length + 1}`, ...input }; createdCases.push(evaluationCase); return { evaluationCase, created: true }; },
    runCase: async (caseId, payload) => ({ evaluationRun: { id: `RUN-${caseId}`, caseId, status: "passed", payload }, created: true }),
    createSet: async (input) => ({ evaluationSet: { id: `SET-${input.resourceType}`, status: "passed", setHash: `sha256:set-${input.resourceType}`, ...input }, created: true }),
    deploy: async (resourceType, resourceId, resourceVersion, input) => { const decision = { id: `DEPLOY-${resourceType}`, resourceType, resourceId, resourceVersion, ...input }; deployed.push(decision); return { decision, created: true }; },
    getFinalStatus: async () => ({ ...initialStatus, resources: initialStatus.resources.map((item) => ({ ...item, deployed: true })) })
  });
  assert.equal(createdCases.length, 4);
  assert.equal(deployed.length, 2);
  assert.equal(createdCases.filter((item) => item.resourceType === "tool").every((item) => item.definition.request.providers.includes("google-scholar")), true);
  assert.equal(result.runtime.resources.every((item) => item.deployed), true);
});

const resource = {
  resourceType: "tool",
  resourceId: "discover-online-literature-v2",
  resourceVersion: "1",
  resourceHash: `sha256:${"a".repeat(64)}`,
  definition: {
    toolId: "discover-online-literature-v2",
    serverId: "scholarly",
    version: "1",
    status: "active",
    activationPolicy: "evaluated-researcher",
    inputSchema: { type: "object" },
    outputSchema: { type: "object" },
    requiredScopes: ["online-literature:search"],
    privacyClasses: ["public"],
    sideEffectLevel: "read-only",
    trustTier: "verified"
  },
  server: { id: "scholarly", trustTier: "verified", health: "healthy", status: "active" }
};

test("Capability Tool evaluation executes only the frozen public Case and persists hashes", async () => {
  let storedCase;
  const created = await createCapabilityEvaluationCase({
    resourceType: "tool",
    resourceId: resource.resourceId,
    resourceVersion: "1",
    name: "Suzuki discovery",
    split: "held-out",
    definition: {
      request: { query: "Suzuki catalyst", queryPrivacy: "public", providers: ["crossref", "openalex"], maxResults: 5 },
      adapterVersion: "scholarly-discovery-adapter-v2",
      requiredProviders: ["crossref", "openalex"],
      minCandidates: 1,
      minDoiCoverage: 1,
      minAccessLabelCoverage: 1
    },
    reason: "Freeze a public held-out query.",
    idempotencyKey: "case-1",
    researcherConfirmed: true
  }, {
    getResource: async () => resource,
    recordCase: async (input) => { storedCase = { id: "CASE-1", ...input }; return { evaluationCase: storedCase, created: true }; }
  });
  assert.match(created.evaluationCase.definitionHash, /^sha256:/);
  assert.equal(storedCase.definition.request.researcherConfirmed, undefined);
  let adapterInput;
  let storedRun;
  const executed = await executeCapabilityEvaluationCase("CASE-1", {
    reason: "Execute the exact held-out query.",
    idempotencyKey: "run-1",
    researcherConfirmed: true
  }, {
    getCase: async () => storedCase,
    getResource: async () => resource,
    adapter: { search: async (input) => {
      adapterInput = input;
      return {
        adapterVersion: "scholarly-discovery-adapter-v2",
        candidates: [{ title: "Paper", doi: "10.1000/test", candidateHash: "sha256:c", providers: [{ provider: "crossref" }], access: { status: "open" }, metadataOnly: true, fullTextRetrieved: false, evidenceEligible: false }],
        providerCalls: [{ provider: "crossref", status: "completed" }, { provider: "openalex", status: "completed" }],
        metadataOnly: true,
        fullTextRetrieved: false,
        evidenceEligible: false,
        formalRecordWrite: false
      };
    } },
    recordRun: async (input) => { storedRun = { id: "RUN-1", ...input }; return { evaluationRun: storedRun, created: true }; }
  });
  assert.equal(adapterInput.researcherConfirmed, true);
  assert.equal(executed.evaluationRun.status, "passed");
  assert.match(executed.evaluationRun.resultHash, /^sha256:/);
});

test("Capability Set and deployment require two passing held-out exact-hash Runs", async () => {
  const cases = [1, 2].map((number) => ({ id: `CASE-${number}`, resourceType: "tool", resourceId: resource.resourceId, resourceVersion: "1", split: "held-out", definitionHash: `sha256:case-${number}` }));
  const runs = cases.map((item, index) => ({ id: `RUN-${index + 1}`, caseId: item.id, resourceType: "tool", resourceId: resource.resourceId, resourceVersion: "1", resourceHash: resource.resourceHash, status: "passed" }));
  let storedSet;
  const created = await createCapabilityEvaluationSet({
    resourceType: "tool",
    resourceId: resource.resourceId,
    resourceVersion: "1",
    evaluationRunIds: runs.map((run) => run.id),
    reason: "Aggregate distinct held-out Runs.",
    idempotencyKey: "set-1",
    researcherConfirmed: true
  }, {
    getResource: async () => resource,
    getRun: async (id) => runs.find((run) => run.id === id),
    getCase: async (id) => cases.find((item) => item.id === id),
    recordSet: async (input) => { storedSet = { id: "SET-1", ...input }; return { evaluationSet: storedSet, created: true }; }
  });
  assert.equal(created.evaluationSet.status, "passed");
  let storedDecision;
  const decision = await decideCapabilityDeployment("tool", resource.resourceId, "1", {
    evaluationSetId: "SET-1",
    expectedResourceHash: resource.resourceHash,
    expectedSetHash: storedSet.setHash,
    action: "activate",
    reason: "Activate only the exact passing Tool.",
    idempotencyKey: "decision-1",
    researcherConfirmed: true
  }, {
    getResource: async () => resource,
    getSet: async () => storedSet,
    recordDecision: async (input) => { storedDecision = input; return { decision: input, created: true }; }
  });
  assert.equal(decision.decision.action, "activate");
  assert.match(storedDecision.decisionHash, /^sha256:/);
  await assert.rejects(decideCapabilityDeployment("tool", resource.resourceId, "1", {
    evaluationSetId: "SET-BAD",
    expectedResourceHash: resource.resourceHash,
    expectedSetHash: "sha256:failed",
    action: "activate",
    reason: "Cannot activate.",
    idempotencyKey: "decision-bad",
    researcherConfirmed: true
  }, { getResource: async () => resource, getSet: async () => ({ ...storedSet, id: "SET-BAD", setHash: "sha256:failed", status: "failed" }) }), /passing held-out/);
});

test("Capability fallback remains request-bound and requires compatible passing Sets", async () => {
  const fallbackResource = { ...resource, resourceId: "discover-online-literature-backup-v1", definition: { ...resource.definition, toolId: "discover-online-literature-backup-v1" } };
  const sets = {
    primary: { id: "SET-1", resourceId: resource.resourceId, status: "passed", setHash: "sha256:set1" },
    fallback: { id: "SET-2", resourceId: fallbackResource.resourceId, status: "passed", setHash: "sha256:set2" }
  };
  let stored;
  const result = await decideCapabilityFallback("RUN-1", {
    requestId: "REQ-1",
    resourceType: "tool",
    primaryResourceId: resource.resourceId,
    fallbackResourceId: fallbackResource.resourceId,
    primaryEvaluationSetId: sets.primary.id,
    fallbackEvaluationSetId: sets.fallback.id,
    decision: "allow",
    expectedRequestHash: "sha256:request",
    reason: "Allow only the compatible evaluated backup.",
    idempotencyKey: "fallback-1",
    researcherConfirmed: true
  }, {
    getRequest: async () => ({ id: "REQ-1", runId: "RUN-1", requestHash: "sha256:request" }),
    getResource: async (_type, id) => id === resource.resourceId ? resource : fallbackResource,
    getSet: async (id) => id === "SET-1" ? sets.primary : sets.fallback,
    recordFallback: async (input) => { stored = input; return { decision: input, created: true }; }
  });
  assert.equal(result.decision.decision, "allow");
  assert.match(stored.decisionHash, /^sha256:/);
});
