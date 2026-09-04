import assert from "node:assert/strict";
import test from "node:test";
import { createRunExperimentProposal, createRunResultAnalysis, decideRunScientificCandidateApproval, ensureApprovedProposalExperiment, submitExperimentResultWithAgentBridge, submitRunProposalExperimentResult } from "../src/services/scientific-loop-service.mjs";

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

test("approving an Experiment Proposal immediately creates its researcher result-queue plan", async () => {
  const proposal = {
    hypothesisArtifactId: "HYP-1",
    objective: "Compare ligands",
    rationale: "Matched comparison",
    proposalHash: "sha256:proposal",
    executionAuthority: "researcher-only",
    formalRecordWritten: false,
    experiment: { change: { variable: "ligand", baselineValue: "PPh3", testValue: "SPhos" }, fixedVariables: {}, controls: [], measurement: "isolated yield", expectedOutcome: "increase", falsifyingOutcome: "no increase" },
    safetyBoundaries: [],
    stopConditions: []
  };
  const candidate = { id: "CAND-1", runId: "RUN-1", projectId: "PRJ-1", artifactType: "experiment-proposal", currentVersion: { id: "CVER-1", content: proposal } };
  let committed;
  const result = await decideRunScientificCandidateApproval("SCA-1", { decision: "approved", reason: "Approved", researcherConfirmed: true }, {
    decideApproval: async () => ({ runId: "RUN-1", candidate, approval: { id: "SCA-1", status: "approved", approvalType: "experiment-proposal", candidateVersionId: "CVER-1" } }),
    getLink: async () => null,
    loadState: async () => ({ project: { id: "PRJ-1", cycle: 1 }, meta: {}, hypotheses: [{ id: "HYP-1", status: "active" }], evidence: [], candidates: [], experiments: [], events: [] }),
    commitProposalExperiment: async (state, link) => { committed = { state, link }; return { state, link }; },
    auditEntropy: async () => {},
    getRun: async () => ({ run: { id: "RUN-1" } })
  });
  assert.equal(committed.state.experiments[0].status, "awaiting-result");
  assert.equal(committed.link.proposalCandidateVersionId, "CVER-1");
  assert.equal(result.candidateApprovalDecision.status, "approved");
});

test("approved Proposal materialization is idempotent when the link already exists", async () => {
  let loaded = false;
  const existing = { experimentId: "EXP-1", proposalHash: "sha256:proposal" };
  const link = await ensureApprovedProposalExperiment({
    runId: "RUN-1",
    projectId: "PRJ-1",
    candidate: { id: "CAND-1", runId: "RUN-1", artifactType: "experiment-proposal", currentVersion: { id: "CVER-1", content: {} } },
    approval: { status: "approved", approvalType: "experiment-proposal", candidateVersionId: "CVER-1" }
  }, {
    getLink: async () => existing,
    loadState: async () => { loaded = true; }
  });
  assert.equal(link, existing);
  assert.equal(loaded, false);
});

test("Result Analysis service accepts only researcher-confirmed formal results", async () => {
  const proposal = { proposalHash: "sha256:proposal", runId: runDetail.run.id };
  let analysisInput;
  const result = await createRunResultAnalysis(runDetail.run.id, { proposalCandidateId: "CAND-1", experimentResultId: "EXR-1", observedValue: 82, expectedValue: 80, tolerance: 5, limitations: [], stepId: "STEP-2", idempotencyKey: "analysis-svc-1", researcherConfirmed: true }, {
    getRun: async () => runDetail,
    getCandidate: async () => ({ id: "CAND-1", runId: runDetail.run.id, artifactType: "experiment-proposal", currentVersion: { id: "CVER-1", content: proposal } }),
    getProposalApproval: async () => ({ candidateVersionId: "CVER-1", status: "approved", approvalType: "experiment-proposal" }),
    loadState: async () => ({ experimentResults: [{ id: "EXR-1", researcherConfirmed: true, evidenceId: "EVD-1", reactionId: "RXN-1", summary: "completed" }] }),
    createCandidate: async (input) => { analysisInput = input; return { candidate: { id: "CAND-2" }, created: true }; }
  });
  assert.equal(result.created, true);
  assert.equal(analysisInput.content.classification, "matches-expectation");
  assert.equal(analysisInput.artifactType, "result-analysis");
});

const resultPayload = {
  submissionKey: "result-service-1",
  hypothesisOutcome: "supported",
  summary: "The matched comparison improved isolated yield.",
  evidenceConfidence: 0.9,
  researcherConfirmed: true,
  autoAnalyze: true,
  analysis: { observedValue: 82, expectedValue: 80, tolerance: 5, limitations: ["single matched comparison"] },
  reaction: { title: "Matched comparison", outcome: "success", observedAt: "2026-08-30T01:00:00.000Z", availableToSystemAt: "2026-08-30T02:00:00.000Z", components: [{ role: "reactant", name: "substrate" }, { role: "product", name: "product" }] }
};

function resultSubmissionDependencies(createAnalysis) {
  return {
    getRun: async () => runDetail,
    getCandidate: async () => ({ id: "CAND-1", runId: runDetail.run.id, artifactType: "experiment-proposal", currentVersion: { id: "CVER-1", stepId: "STEP-1", content: { hypothesisArtifactId: "HYP-1" } } }),
    getProposalApproval: async () => ({ candidateVersionId: "CVER-1", status: "approved", approvalType: "experiment-proposal" }),
    getLink: async () => ({ experimentId: "EXP-1", executionAuthority: "researcher-only" }),
    submitResult: async () => ({ experimentResults: [{ id: "EXR-1", experimentId: "EXP-1", researcherConfirmed: true }], metrics: { completedExperiments: 1 } }),
    createAnalysis
  };
}

test("Experiment Result entry automatically drafts Analysis from the exact formal result", async () => {
  let analysisInput;
  const result = await submitRunProposalExperimentResult(runDetail.run.id, "CAND-1", resultPayload, resultSubmissionDependencies(async (_runId, input) => {
    analysisInput = input;
    return { candidate: { id: "CAND-ANALYSIS-1" }, approval: { id: "SCA-ANALYSIS-1" } };
  }));
  assert.equal(result.experimentResult.id, "EXR-1");
  assert.equal(result.analysisCandidate.id, "CAND-ANALYSIS-1");
  assert.equal(result.analysisError, null);
  assert.equal(analysisInput.proposalCandidateId, "CAND-1");
  assert.equal(analysisInput.experimentResultId, "EXR-1");
  assert.equal(analysisInput.researcherConfirmed, true);
});

test("Experiment Result remains committed when automatic Analysis drafting fails", async () => {
  const result = await submitRunProposalExperimentResult(runDetail.run.id, "CAND-1", resultPayload, resultSubmissionDependencies(async () => {
    const error = new Error("analysis unavailable");
    error.code = "ANALYSIS_UNAVAILABLE";
    throw error;
  }));
  assert.equal(result.experimentResult.id, "EXR-1");
  assert.equal(result.metrics.completedExperiments, 1);
  assert.equal(result.analysisCandidate, null);
  assert.deepEqual(result.analysisError, { code: "ANALYSIS_UNAVAILABLE", message: "analysis unavailable" });
});

test("generic Experiment Result entry bridges Agent proposal experiments into automatic Analysis", async () => {
  let routed;
  const state = { experiments: [{ id: "EXP-1", status: "completed" }] };
  const result = await submitExperimentResultWithAgentBridge("PRJ-1", "EXP-1", {
    ...resultPayload,
    analysis: undefined,
    summary: "[SIMULATED SOFTWARE TEST DATA - NOT A REAL EXPERIMENT] virtual result",
    reaction: { ...resultPayload.reaction, yieldPercent: 83 }
  }, {
    getLinkByExperiment: async () => ({ projectId: "PRJ-1", experimentId: "EXP-1", runId: "RUN-1", proposalCandidateId: "CAND-1" }),
    submitRunResult: async (runId, candidateId, payload) => {
      routed = { runId, candidateId, payload };
      return { state };
    }
  });
  assert.equal(result, state);
  assert.equal(routed.runId, "RUN-1");
  assert.equal(routed.candidateId, "CAND-1");
  assert.equal(routed.payload.autoAnalyze, true);
  assert.equal(routed.payload.analysis.observedValue, 83);
  assert.match(routed.payload.analysis.limitations[1], /simulated software-test data/i);
});

test("generic Experiment Result entry preserves the ordinary project path when no Agent link exists", async () => {
  let submitted;
  const state = { experiments: [{ id: "EXP-PLAIN", status: "completed" }] };
  const result = await submitExperimentResultWithAgentBridge("PRJ-1", "EXP-PLAIN", resultPayload, {
    getLinkByExperiment: async () => null,
    submitResult: async (projectId, experimentId, payload) => {
      submitted = { projectId, experimentId, payload };
      return state;
    }
  });
  assert.equal(result, state);
  assert.deepEqual(submitted, { projectId: "PRJ-1", experimentId: "EXP-PLAIN", payload: resultPayload });
});
