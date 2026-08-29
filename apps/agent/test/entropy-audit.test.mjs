import assert from "node:assert/strict";
import test from "node:test";
import { auditEntropy, buildHumanIntervention } from "../src/index.mjs";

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
