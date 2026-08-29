import { analyzeExperimentResult, buildExperimentProposal, verifyExperimentProposal, verifyResultAnalysis } from "@auto-r/agent";
import { validateApprovalDecisionInput, validateExperimentProposalInput, validateResultAnalysisInput } from "@auto-r/contracts/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import { getAgentCandidate } from "../repositories/agent-candidate-repository.mjs";
import {
  createVerifiedScientificCandidate,
  decideScientificCandidateApproval,
  getApprovedScientificCandidateApproval
} from "../repositories/scientific-candidate-approval-repository.mjs";

export async function decideRunScientificCandidateApproval(approvalId, payload) {
  const decision = await decideScientificCandidateApproval(approvalId, validateApprovalDecisionInput(payload));
  return { ...await getAgentRun(decision.runId), candidateApprovalDecision: decision.approval };
}
import { loadState } from "../repositories/research-state-repository.mjs";

export async function createRunExperimentProposal(runId, payload, dependencies = {}) {
  const input = (dependencies.validateProposal || validateExperimentProposalInput)(payload);
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  if (!detail.workflowStages?.[4] || detail.workflowStages[4].status !== "ready") throw new Error("Experiment Proposal requires Workflow Stage 5 to be ready");
  if (!["planned", "waiting-for-researcher"].includes(detail.run.status) || detail.run.verifiedState.planApproved !== true) throw new Error("Experiment Proposal requires a researcher-approved active Run");
  const state = await (dependencies.loadState || loadState)(detail.run.projectId);
  const hypothesis = (state.hypotheses || []).find((item) => item.id === input.hypothesisId);
  if (!hypothesis || hypothesis.status === "retired") throw new Error("Experiment Proposal requires an active formal Hypothesis in the current Project");
  const proposal = buildExperimentProposal({
    runId,
    hypothesisArtifactId: hypothesis.id,
    hypothesisStatement: hypothesis.statement,
    objective: input.objective,
    variable: input.variable,
    baselineValue: input.baselineValue,
    testValue: input.testValue,
    fixedVariables: input.fixedVariables,
    controls: input.controls,
    measurement: input.measurement,
    expectedOutcome: input.expectedOutcome,
    falsifyingOutcome: input.falsifyingOutcome,
    rationale: input.rationale,
    sourceSpanIds: input.sourceSpanIds,
    safetyBoundaries: input.safetyBoundaries,
    stopConditions: input.stopConditions
  });
  const verification = (dependencies.verifyProposal || verifyExperimentProposal)(proposal);
  return (dependencies.createCandidate || createVerifiedScientificCandidate)({
    runId,
    projectId: detail.run.projectId,
    artifactType: "experiment-proposal",
    stepId: input.stepId,
    content: proposal,
    sourceSpanIds: proposal.sourceSpanIds,
    createdByAgentId: "experiment-agent",
    idempotencyKey: input.idempotencyKey,
    verification,
    approvalType: "experiment-proposal",
    requestedAction: "approve-experiment-proposal",
    rationale: "Confirm what experiment should be performed and why. Approval does not grant Auto R execution authority.",
    riskLevel: "researcher-execution-only"
  });
}

export async function createRunResultAnalysis(runId, payload, dependencies = {}) {
  const input = (dependencies.validateAnalysis || validateResultAnalysisInput)(payload);
  if (input.researcherConfirmed !== true) throw new Error("Result Analysis requires researcher confirmation of the source Experiment Result");
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  if (!detail.workflowStages?.[5] || detail.workflowStages[5].status !== "ready") throw new Error("Result Analysis requires Workflow Stage 6 to be ready");
  const proposalCandidate = await (dependencies.getCandidate || getAgentCandidate)(input.proposalCandidateId);
  if (proposalCandidate.runId !== runId || proposalCandidate.artifactType !== "experiment-proposal" || !proposalCandidate.currentVersion) throw new Error("Result Analysis proposal binding is invalid");
  const proposalApproval = await (dependencies.getProposalApproval || getApprovedScientificCandidateApproval)(input.proposalCandidateId, "experiment-proposal");
  if (!proposalApproval || proposalApproval.candidateVersionId !== proposalCandidate.currentVersion.id) throw new Error("Result Analysis requires the exact approved Experiment Proposal Candidate Version");
  const state = await (dependencies.loadState || loadState)(detail.run.projectId);
  const result = (state.experimentResults || []).find((item) => item.id === input.experimentResultId && item.researcherConfirmed === true);
  if (!result) throw new Error("Result Analysis requires a researcher-confirmed Experiment Result in the current Project");
  const analysis = analyzeExperimentResult({
    runId,
    proposalCandidateId: proposalCandidate.id,
    proposal: proposalCandidate.currentVersion.content,
    experimentResultId: result.id,
    observedOutcome: result.summary || result.reactionOutcome || result.hypothesisOutcome,
    observedValue: input.observedValue,
    expectedValue: input.expectedValue,
    tolerance: input.tolerance,
    sourceRecordIds: [result.evidenceId, result.reactionId].filter(Boolean),
    limitations: input.limitations
  });
  const verification = (dependencies.verifyAnalysis || verifyResultAnalysis)(analysis);
  return (dependencies.createCandidate || createVerifiedScientificCandidate)({
    runId,
    projectId: detail.run.projectId,
    artifactType: "result-analysis",
    stepId: input.stepId,
    content: analysis,
    sourceSpanIds: [],
    createdByAgentId: "result-analysis-agent",
    idempotencyKey: input.idempotencyKey,
    verification,
    approvalType: "result-analysis",
    requestedAction: "approve-result-analysis",
    rationale: "Confirm whether the observed formal result supports the expectation and the bounded next action.",
    riskLevel: "scientific-interpretation"
  });
}
