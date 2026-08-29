import assert from "node:assert/strict";
import test from "node:test";
import { createRunExperimentProposal, createRunResultAnalysis } from "../src/services/scientific-loop-service.mjs";

const runDetail = {
  run: { id: "RUN-SCI-SVC-1", projectId: "PRJ-1", status: "planned", verifiedState: { planApproved: true } },
  workflowStages: Array.from({ length: 6 }, (_, stageIndex) => ({ stageIndex, status: stageIndex >= 4 ? "ready" : "completed" }))
};

test("Experiment Proposal service requires active formal Hypothesis and creates a draft Candidate", async () => {
  let candidateInput;
  const result = await createRunExperimentProposal(runDetail.run.id, {
    hypothesisId: "HYP-1", stepId: "STEP-1", objective: "Test ligand effect", variable: "ligand", baselineValue: "L0", testValue: "L1", fixedVariables: { substrate: "S1" }, controls: ["no-ligand"], measurement: "yield", expectedOutcome: "increase", falsifyingOutcome: "no increase", rationale: "single-variable test", sourceSpanIds: ["LIT:p1"], safetyBoundaries: ["researcher-only"], stopConditions: ["one comparison"], idempotencyKey: "proposal-svc-1"
  }, {
    getRun: async () => runDetail,
    loadState: async () => ({ hypotheses: [{ id: "HYP-1", statement: "Ligand affects yield", status: "active" }] }),
    createCandidate: async (input) => { candidateInput = input; return { candidate: { id: "CAND-1", currentVersion: { content: input.content } }, created: true }; }
  });
  assert.equal(result.created, true);
  assert.equal(candidateInput.artifactType, "experiment-proposal");
  assert.equal(candidateInput.content.executionAuthority, "researcher-only");
});

test("Result Analysis service accepts only researcher-confirmed formal results", async () => {
  const proposal = { proposalHash: "sha256:proposal", runId: runDetail.run.id };
  let analysisInput;
  const result = await createRunResultAnalysis(runDetail.run.id, { proposalCandidateId: "CAND-1", experimentResultId: "EXR-1", observedValue: 82, expectedValue: 80, tolerance: 5, limitations: [], stepId: "STEP-2", idempotencyKey: "analysis-svc-1", researcherConfirmed: true }, {
    getRun: async () => runDetail,
    getCandidate: async () => ({ id: "CAND-1", runId: runDetail.run.id, artifactType: "experiment-proposal", currentVersion: { id: "CVER-1", content: proposal } }),
    getProposalApproval: async () => ({ candidateVersionId: "CVER-1", status: "approved" }),
    loadState: async () => ({ experimentResults: [{ id: "EXR-1", researcherConfirmed: true, evidenceId: "EVD-1", reactionId: "RXN-1", summary: "completed" }] }),
    createCandidate: async (input) => { analysisInput = input; return { candidate: { id: "CAND-2" }, created: true }; }
  });
  assert.equal(result.created, true);
  assert.equal(analysisInput.content.classification, "matches-expectation");
  assert.equal(analysisInput.artifactType, "result-analysis");
});
