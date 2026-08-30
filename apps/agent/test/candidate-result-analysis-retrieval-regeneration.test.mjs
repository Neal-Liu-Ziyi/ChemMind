import assert from "node:assert/strict";
import test from "node:test";
import { buildSourceSupportedResultAnalysisRegeneration, verifySourceSupportedResultAnalysisRegeneration } from "../src/index.mjs";

const action = { id: "CANA-A", route: "retrieve", candidateVersionId: "CAND-A-V1", findingId: "CANF-A", runId: "RUN-1" };
const candidate = { id: "CAND-A", artifactType: "result-analysis", currentVersion: { id: "CAND-A-V1", contentHash: "sha256:old", sourceSpanIds: [], content: { classification: "inconclusive" } } };
const run = { id: "RUN-1", projectId: "PRJ-1" };
const retrievalReturn = { id: "CARR-1", actionId: action.id, artifactId: "ART-R", returnHash: "sha256:return", sourceSpanIds: ["LIT-2:p3"] };
const retrievalArtifact = { id: "ART-R", content: { candidateAction: { actionId: action.id }, sourceSpans: [{ documentId: "LIT-2", pageNumber: 3 }] } };
const analysisInputs = {
  proposalCandidate: { id: "CAND-P", runId: "RUN-1", artifactType: "experiment-proposal", currentVersion: { id: "CAND-P-V1", contentHash: "sha256:proposal-content", content: { proposalHash: "sha256:proposal", experiment: { measurement: "isolated yield" } } } },
  proposalApproval: { id: "SCA-P", runId: "RUN-1", candidateId: "CAND-P", candidateVersionId: "CAND-P-V1", approvalType: "experiment-proposal", status: "approved", researcherConfirmed: true },
  proposalExperimentLink: { id: "APE-1", runId: "RUN-1", proposalCandidateId: "CAND-P", proposalCandidateVersionId: "CAND-P-V1", experimentId: "EXP-1", proposalHash: "sha256:proposal", executionAuthority: "researcher-only" },
  experimentResult: { id: "EXR-1", projectId: "PRJ-1", experimentId: "EXP-1", evidenceId: "EVD-1", reactionId: "RXN-1", summary: "The isolated yield improved as expected.", researcherConfirmed: true, immutable: true },
  reactionRecord: { id: "RXN-1", projectId: "PRJ-1", yieldPercent: 82, immutable: true }
};

test("Analysis Retrieval adds Source support without changing formal conclusions", () => {
  const generation = buildSourceSupportedResultAnalysisRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, run, analysisInputs });
  assert.deepEqual(generation.sourceSpanIds, ["LIT-2:p3"]);
  assert.equal(generation.content.classification, "matches-expectation");
  assert.equal(generation.content.observedValue, 82);
  assert.equal(generation.content.retrievalSupport.formalResultModified, false);
  assert.equal(generation.content.retrievalSupport.scientificConclusionIntroducedByRetrieval, false);
  assert.equal(verifySourceSupportedResultAnalysisRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, run, analysisInputs, generation }).status, "passed");
});

test("Analysis Retrieval Verifier rejects a changed classification", () => {
  const generation = buildSourceSupportedResultAnalysisRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, run, analysisInputs });
  generation.content.classification = "contradicts-expectation";
  const verification = verifySourceSupportedResultAnalysisRegeneration({ action, candidate, retrievalReturn, retrievalArtifact, run, analysisInputs, generation });
  assert.equal(verification.status, "failed");
  assert.ok(verification.findings.some((item) => item.code === "RESULT_ANALYSIS_REGENERATION_CONTENT_INVALID"));
});

test("Analysis Retrieval rejects Source Return drift", () => {
  const drifted = { ...retrievalArtifact, content: { ...retrievalArtifact.content, sourceSpans: [{ documentId: "OTHER", pageNumber: 3 }] } };
  assert.throws(() => buildSourceSupportedResultAnalysisRegeneration({ action, candidate, retrievalReturn, retrievalArtifact: drifted, run, analysisInputs }), /Source lineage/);
});
