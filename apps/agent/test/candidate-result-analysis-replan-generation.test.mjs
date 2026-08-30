import assert from "node:assert/strict";
import test from "node:test";
import { buildResultAnalysisReplanReplacement, verifyResultAnalysisReplanReplacement } from "../src/index.mjs";

const action = { id: "CANA-A", route: "replan", status: "waiting-for-adapter", candidateVersionId: "CAND-A-V1", findingId: "CANF-A", runId: "RUN-1" };
const candidate = { id: "CAND-A", artifactType: "result-analysis", currentVersion: { id: "CAND-A-V1", contentHash: "sha256:old", sourceSpanIds: [], content: { classification: "incorrect" } } };
const replanReturn = { id: "CARP-1", actionId: action.id, findingId: action.findingId, runId: "RUN-1", researchBriefId: "BRF-1", researchBriefVersion: 2, returnHash: "sha256:return", planHash: "sha256:plan", plan: { artifactType: "result-analysis" }, decision: { id: "CARD-1", decision: "approved", decisionHash: "sha256:decision" } };
const run = { id: "RUN-1", projectId: "PRJ-1", researchBriefId: "BRF-1", researchBriefVersion: 2 };
const brief = { id: "BRF-1", version: 2 };
const analysisInputs = {
  proposalCandidate: { id: "CAND-P", runId: "RUN-1", artifactType: "experiment-proposal", currentVersion: { id: "CAND-P-V1", contentHash: "sha256:proposal-content", content: { proposalHash: "sha256:proposal", experiment: { measurement: "isolated yield" } } } },
  proposalApproval: { id: "SCA-P", runId: "RUN-1", candidateId: "CAND-P", candidateVersionId: "CAND-P-V1", approvalType: "experiment-proposal", status: "approved", researcherConfirmed: true },
  proposalExperimentLink: { id: "APE-1", runId: "RUN-1", proposalCandidateId: "CAND-P", proposalCandidateVersionId: "CAND-P-V1", experimentId: "EXP-1", proposalHash: "sha256:proposal", executionAuthority: "researcher-only" },
  experimentResult: { id: "EXR-1", projectId: "PRJ-1", experimentId: "EXP-1", evidenceId: "EVD-1", reactionId: "RXN-1", summary: "The isolated yield improved as expected.", researcherConfirmed: true, immutable: true },
  reactionRecord: { id: "RXN-1", projectId: "PRJ-1", yieldPercent: 82, immutable: true }
};

test("approved Result Analysis Replan rebuilds from authoritative records", () => {
  const generation = buildResultAnalysisReplanReplacement({ action, candidate, replanReturn, run, brief, analysisInputs });
  assert.equal(generation.content.observedValue, 82);
  assert.equal(generation.content.classification, "matches-expectation");
  assert.equal(generation.replanScientificContentUsed, false);
  assert.equal(verifyResultAnalysisReplanReplacement({ action, candidate, replanReturn, run, brief, analysisInputs, generation }).status, "passed");
});

test("Result Analysis Replan Verifier rejects Decision drift", () => {
  const generation = buildResultAnalysisReplanReplacement({ action, candidate, replanReturn, run, brief, analysisInputs });
  const changed = { ...replanReturn, decision: { ...replanReturn.decision, decisionHash: "sha256:changed" } };
  const verification = verifyResultAnalysisReplanReplacement({ action, candidate, replanReturn: changed, run, brief, analysisInputs, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "RESULT_ANALYSIS_REPLAN_BINDING_INVALID"));
});

test("Result Analysis Replan rejects a non-approved Decision", () => {
  const rejected = { ...replanReturn, decision: { ...replanReturn.decision, decision: "rejected" } };
  assert.throws(() => buildResultAnalysisReplanReplacement({ action, candidate, replanReturn: rejected, run, brief, analysisInputs }), /binding/);
});
