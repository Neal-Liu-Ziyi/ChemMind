import { analyzeExperimentResult, buildExperimentProposal } from "@auto-r/agent";
import { validateExperimentProposalInput, validateResultAnalysisInput } from "@auto-r/contracts/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import { createAgentCandidate, getAgentCandidate } from "../repositories/agent-candidate-repository.mjs";
import { loadState } from "../repositories/research-state-repository.mjs";

export async function createRunExperimentProposal(runId, payload, dependencies = {}) {
  const input = (dependencies.validateProposal || validateExperimentProposalInput)(payload);
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  if (detail.run.status !== "planned" || detail.run.verifiedState.planApproved !== true) throw new Error("Experiment Proposal requires a researcher-approved planned Run");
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
  return (dependencies.createCandidate || createAgentCandidate)({ runId, projectId: detail.run.projectId, artifactType: "experiment-proposal", scope: "run", stepId: input.stepId, content: proposal, sourceSpanIds: proposal.sourceSpanIds, createdByAgentId: "experiment-agent", idempotencyKey: input.idempotencyKey });
}

export async function createRunResultAnalysis(runId, payload, dependencies = {}) {
  const input = (dependencies.validateAnalysis || validateResultAnalysisInput)(payload);
  if (input.researcherConfirmed !== true) throw new Error("Result Analysis requires researcher confirmation of the source Experiment Result");
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  const proposalCandidate = await (dependencies.getCandidate || getAgentCandidate)(input.proposalCandidateId);
  if (proposalCandidate.runId !== runId || proposalCandidate.artifactType !== "experiment-proposal" || !proposalCandidate.currentVersion) throw new Error("Result Analysis proposal binding is invalid");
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
  return (dependencies.createCandidate || createAgentCandidate)({ runId, projectId: detail.run.projectId, artifactType: "result-analysis", scope: "run", stepId: input.stepId, content: analysis, sourceSpanIds: [], createdByAgentId: "result-analysis-agent", idempotencyKey: input.idempotencyKey });
}
