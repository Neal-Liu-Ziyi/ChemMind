import assert from "node:assert/strict";
import test from "node:test";
import { auditEntropy, buildHumanIntervention, deriveEntropyResources, planEntropyCleanup } from "../src/index.mjs";

test("Entropy Audit identifies residue, duplicates and high-risk permission expansion", () => {
  const result = auditEntropy({ runId: "RUN-ENT-001", resources: [
    { id: "BR-003", category: "abandoned-branch", severity: 1, evidenceEventIds: ["EV-1"] },
    { id: "CAP-1", category: "permission-expansion", severity: 3 },
    { id: "CTX-1", category: "unreplayable-context" },
    { id: "CTX-1", category: "unreplayable-context" }
  ], baseline: { findingCount: 1 } });
  assert.equal(result.status, "review-required");
  assert.equal(result.highRisk, true);
  assert.equal(result.findings.filter((finding) => finding.category === "duplicate").length, 1);
  assert.match(result.auditHash, /^sha256:/);
});
test("Entropy resources derive from authoritative lifecycle and cleanup is category-bound", () => {
  const resources = deriveEntropyResources({
    detail: {
      run: { id: "RUN-1" },
      capabilityLoads: [{ id: "LOAD-1", status: "loaded" }],
      capabilityLifecycleEvents: [],
      skillLoads: [],
      skillLifecycleEvents: [],
      teamPlans: [],
      steps: []
    },
    security: {
      sandboxes: [{ id: "SBX-1", status: "provisioned" }],
      tokens: [{ tokenId: "TOK-1", status: "active" }]
    },
    recovery: { jobs: [] }
  });
  const audit = {
    id: "ENT-1",
    runId: "RUN-1",
    auditHash: "sha256:a",
    findings: auditEntropy({ runId: "RUN-1", resources }).findings
  };
  assert.equal(resources.length, 3);
  assert.equal(planEntropyCleanup({
    audit,
    resourceId: "SBX-1",
    category: "scratch-residue",
    action: "destroy",
    reason: "Cleanup the exact Sandbox.",
    researcherConfirmed: true
  }).action, "destroy");
  assert.throws(() => planEntropyCleanup({
    audit,
    resourceId: "SBX-1",
    category: "scratch-residue",
    action: "revoke",
    reason: "Invalid action.",
    researcherConfirmed: true
  }), /not allowed/);
});

test("Entropy cleanup rejects an ambiguous Resource ID across categories", () => {
  const audit = {
    id: "ENT-2",
    runId: "RUN-1",
    auditHash: "sha256:b",
    findings: [
      { resourceId: "RES-1", category: "orphan" },
      { resourceId: "RES-1", category: "duplicate" }
    ]
  };
  assert.throws(() => planEntropyCleanup({
    audit,
    resourceId: "RES-1",
    action: "isolate",
    reason: "Ambiguous cleanup.",
    researcherConfirmed: true
  }), /one exact finding/);
});

test("Clean Run has zero entropy and is replayable", () => {
  const result = auditEntropy({ runId: "RUN-ENT-002", resources: [] });
  assert.equal(result.status, "clean");
  assert.equal(result.findingCount, 0);
});

test("Human Intervention separates avoidable Harness substitution from required governance", () => {
  const intervention = buildHumanIntervention({ runId: "RUN-ENT-003", stepId: "STEP-1", interventionType: "corrected-source-selection", reason: "Agent selected an unrelated paper.", avoidable: true, burdenLevel: 1, burdenMinutes: 4, harnessGap: "retrieval-routing", changedResourceIds: ["SRC-1"] });
  assert.equal(intervention.avoidable, true);
  assert.equal(intervention.burdenMinutes, 4);
  assert.match(intervention.interventionHash, /^sha256:/);
  assert.throws(() => buildHumanIntervention({ runId: "RUN-ENT-004", interventionType: "approval", reason: "Required approval", avoidable: false, burdenLevel: 0, researcherConfirmed: false }), /confirmation/);
});
