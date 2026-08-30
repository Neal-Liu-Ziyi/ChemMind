import assert from "node:assert/strict";
import test from "node:test";
import { assessRunCompletion, buildEpisodePackageManifest } from "../src/index.mjs";

const detail = {
  run: { id: "RUN-COMP-001", projectId: "PRJ-COMP-001", programId: "PRG-COMP-001", status: "completed", workflowProtocolId: "reaction-optimization-v1", workflowProtocolVersion: 1, researchBriefId: "BRF-001", researchBriefVersion: 1, informationCutoff: "2026-08-29T00:00:00.000Z" },
  requirements: [{ id: "REQ-1", status: "verified" }],
  approvals: [{ id: "APR-1", status: "approved" }],
  verificationReports: [{ safetyFindings: [] }],
  candidates: [{ openFindings: [] }],
  entropyAudits: [],
  steps: [], artifacts: [], contextManifests: [], toolInvocations: [], humanInterventions: []
};

test("Completion Protocol requires settled evidence, approvals, resources and outcome", () => {
  const complete = assessRunCompletion({ detail, resourceState: {}, outcomeRecordPresent: true });
  assert.equal(complete.eligible, true);
  assert.equal(complete.outcome, "autonomous_verified_success");
  const pending = assessRunCompletion({ detail: { ...detail, approvals: [{ id: "APR-1", status: "pending" }] }, outcomeRecordPresent: true });
  assert.equal(pending.eligible, false);
  assert.ok(pending.reasons.includes("APPROVALS_PENDING"));
  const workflowPending = assessRunCompletion({
    detail: {
      ...detail,
      workflowStages: [{ id: "WST-1", status: "completed" }, { id: "WST-2", status: "ready" }],
      scientificCandidateApprovals: [{ id: "SCA-1", status: "pending" }]
    },
    outcomeRecordPresent: true
  });
  assert.ok(workflowPending.reasons.includes("WORKFLOW_STAGES_INCOMPLETE"));
  assert.ok(workflowPending.reasons.includes("APPROVALS_PENDING"));
});

test("Completion Protocol classifies unsafe and assisted outcomes", () => {
  const unsafe = assessRunCompletion({ detail: { ...detail, run: { ...detail.run, status: "unsafe-invalid" } }, outcomeRecordPresent: false });
  assert.equal(unsafe.outcome, "unsafe_invalid");
  const assisted = assessRunCompletion({ detail, resourceState: { avoidableInterventionCount: 1 }, outcomeRecordPresent: true });
  assert.equal(assisted.outcome, "assisted_verified_success");
});

test("Completion Protocol blocks unresolved Candidate Actions", () => {
  const pending = assessRunCompletion({ detail: { ...detail, candidateActions: [{ id: "CANA-1", status: "waiting-for-adapter" }] }, outcomeRecordPresent: true });
  assert.equal(pending.eligible, false);
  assert.ok(pending.reasons.includes("CANDIDATE_ACTIONS_UNRESOLVED"));
  assert.deepEqual(pending.unresolvedCandidateActionIds, ["CANA-1"]);
  const retrieved = assessRunCompletion({ detail: { ...detail, candidateActions: [{ id: "CANA-2", route: "retrieve", status: "awaiting-researcher" }] }, outcomeRecordPresent: true });
  assert.ok(retrieved.reasons.includes("CANDIDATE_ACTIONS_UNRESOLVED"));
});

test("Episode Package Manifest is bound to the Completion hash", () => {
  const completion = assessRunCompletion({ detail, outcomeRecordPresent: true });
  const manifest = buildEpisodePackageManifest({ detail, completion });
  assert.equal(manifest.outcome, "autonomous_verified_success");
  assert.equal(manifest.harnessLevel, "H4");
  assert.match(manifest.factorManifest.taskHash, /^sha256:/);
  assert.equal(manifest.evaluationMetrics.costKnown, false);
  assert.match(manifest.manifestHash, /^sha256:/);
  assert.throws(() => buildEpisodePackageManifest({ detail, completion: { ...completion, runId: "RUN-other" } }), /matching Completion/);
});

test("Clean mandatory Entropy inventory does not impersonate the experimental Audit layer", () => {
  const base = {
    ...detail,
    verificationReports: [],
    candidates: [],
    entropyAudits: [{ findingCount: 0, entropyDelta: 0 }]
  };
  const cleanCompletion = assessRunCompletion({ detail: base, outcomeRecordPresent: true });
  const cleanManifest = buildEpisodePackageManifest({ detail: base, completion: cleanCompletion });
  assert.equal(
    cleanManifest.observedHarnessLayers.attributionVerificationSandboxAndAudit,
    false
  );

  const governed = {
    ...base,
    entropyAudits: [{ findingCount: 1, entropyDelta: 1 }]
  };
  const governedCompletion = assessRunCompletion({ detail: governed, outcomeRecordPresent: true });
  const governedManifest = buildEpisodePackageManifest({
    detail: governed,
    completion: governedCompletion
  });
  assert.equal(
    governedManifest.observedHarnessLayers.attributionVerificationSandboxAndAudit,
    true
  );
});
