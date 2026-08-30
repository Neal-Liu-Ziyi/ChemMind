import assert from "node:assert/strict";
import test from "node:test";
import { buildCriticalResultAnalysisReplacement, verifyCriticalResultAnalysisReplacement } from "../src/index.mjs";

const action = { id: "CANA-A", route: "regenerate", candidateVersionId: "CAND-A-V1", findingId: "CANF-A", runId: "RUN-1" };
const candidate = { id: "CAND-A", artifactType: "result-analysis", currentVersion: { id: "CAND-A-V1", contentHash: "sha256:flawed", sourceSpanIds: [], content: { observedOutcome: "fabricated result" } } };
const finding = { id: "CANF-A", classification: "critically-flawed", findingHash: "sha256:finding" };
const run = { id: "RUN-1", projectId: "PRJ-1", stateVersion: 8, researchBriefId: "BRF-1", researchBriefVersion: 2 };
const brief = { id: "BRF-1", version: 2 };
const proposal = { proposalHash: "sha256:proposal", experiment: { measurement: "isolated yield" } };
const analysisInputs = {
  proposalCandidate: { id: "CAND-P", runId: "RUN-1", artifactType: "experiment-proposal", currentVersion: { id: "CAND-P-V1", contentHash: "sha256:proposal-content", content: proposal } },
  proposalApproval: { id: "SCA-P", runId: "RUN-1", candidateId: "CAND-P", candidateVersionId: "CAND-P-V1", approvalType: "experiment-proposal", status: "approved", researcherConfirmed: true },
  proposalExperimentLink: { id: "APE-1", runId: "RUN-1", proposalCandidateId: "CAND-P", proposalCandidateVersionId: "CAND-P-V1", experimentId: "EXP-1", proposalHash: "sha256:proposal", executionAuthority: "researcher-only" },
  experimentResult: { id: "EXR-1", projectId: "PRJ-1", experimentId: "EXP-1", evidenceId: "EVD-1", reactionId: "RXN-1", summary: "The isolated yield improved as expected.", researcherConfirmed: true, immutable: true },
  reactionRecord: { id: "RXN-1", projectId: "PRJ-1", yieldPercent: 82, immutable: true }
};

test("critical Result Analysis replacement uses only approved authoritative records", () => {
  const generation = buildCriticalResultAnalysisReplacement({ action, candidate, finding, run, brief, analysisInputs });
  assert.equal(generation.content.observedValue, 82);
  assert.equal(generation.content.classification, "matches-expectation");
  assert.equal(generation.content.sourceCandidateContentUsed, false);
  assert.equal(generation.content.authoritativeInputBinding.formalResultModified, false);
  assert.equal(generation.content.observedOutcome.includes("fabricated"), false);
  assert.equal(verifyCriticalResultAnalysisReplacement({ action, candidate, finding, run, brief, analysisInputs, generation }).status, "passed");
});

test("critical Result Analysis Verifier rejects flawed Candidate reuse", () => {
  const generation = buildCriticalResultAnalysisReplacement({ action, candidate, finding, run, brief, analysisInputs });
  generation.content.observedOutcome = candidate.currentVersion.content.observedOutcome;
  const verification = verifyCriticalResultAnalysisReplacement({ action, candidate, finding, run, brief, analysisInputs, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "RESULT_ANALYSIS_GENERATION_CONTENT_INVALID"));
});

test("critical Result Analysis rejects an unconfirmed formal Result", () => {
  const unconfirmed = { ...analysisInputs, experimentResult: { ...analysisInputs.experimentResult, researcherConfirmed: false } };
  assert.throws(() => buildCriticalResultAnalysisReplacement({ action, candidate, finding, run, brief, analysisInputs: unconfirmed }), /researcher-confirmed formal Result/);
});
