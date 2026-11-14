import crypto from "node:crypto";
import { analyzeExperimentResult, buildExperimentProposal, verifyExperimentProposal, verifyResultAnalysis } from "@auto-r/agent";
import { registerApprovedProposalExperiment } from "@auto-r/research-core";
import { validateApprovalDecisionInput, validateExperimentProposalInput, validateResultAnalysisInput, validateScientificRunHandoffInput } from "@auto-r/contracts/agent";
import { createAgentRun, getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import { getAgentCandidate } from "../repositories/agent-candidate-repository.mjs";
import {
  createVerifiedScientificCandidate,
  decideScientificCandidateApproval,
  getApprovedScientificCandidateApproval
} from "../repositories/scientific-candidate-approval-repository.mjs";
import {
  commitAgentProposalExperiment,
  getAgentProposalExperimentLink,
  getAgentProposalExperimentLinkByExperiment,
  loadState
} from "../repositories/research-state-repository.mjs";
import { submitExperimentResult } from "./research-service.mjs";
import { getModelProviderStatus } from "./model-provider-config.mjs";
import {
  getScientificRunHandoffByAnalysisVersion,
  recordScientificRunHandoff
} from "../repositories/scientific-run-handoff-repository.mjs";
import { runAutomaticEntropyAudit } from "./operations-audit-service.mjs";

export async function decideRunScientificCandidateApproval(approvalId, payload, dependencies = {}) {
  const decision = await (
    dependencies.decideApproval || decideScientificCandidateApproval
  )(approvalId, validateApprovalDecisionInput(payload));
  if (decision.approval?.status === "approved"
      && decision.approval.approvalType === "experiment-proposal"
      && decision.candidate) {
    await ensureApprovedProposalExperiment({
      runId: decision.runId,
      projectId: decision.candidate.projectId,
      candidate: decision.candidate,
      approval: decision.approval
    }, dependencies);
  }
  await (dependencies.auditEntropy || runAutomaticEntropyAudit)(decision.runId, {
    boundaryType: "workflow-approval",
    boundaryId: approvalId
  });
  return {
    ...await (dependencies.getRun || getAgentRun)(decision.runId),
    candidateApprovalDecision: decision.approval
  };
}

export async function getRunScientificLoopInputs(runId) {
  const detail = await getAgentRun(runId);
  const approvedByCandidate = new Map(
    detail.scientificCandidateApprovals
      .filter((approval) => approval.approvalType === "experiment-proposal" && approval.status === "approved")
      .map((approval) => [approval.candidateId, approval])
  );
  await Promise.all(detail.candidates
    .filter((candidate) => candidate.artifactType === "experiment-proposal"
      && candidate.currentVersion
      && approvedByCandidate.get(candidate.id)?.candidateVersionId === candidate.currentVersion.id)
    .map((candidate) => ensureApprovedProposalExperiment({
      runId,
      projectId: detail.run.projectId,
      candidate,
      approval: approvedByCandidate.get(candidate.id)
    })));
  const state = await loadState(detail.run.projectId);
  const approvedProposals = await Promise.all(detail.candidates
    .filter((candidate) => candidate.artifactType === "experiment-proposal" && candidate.currentVersion && approvedByCandidate.get(candidate.id)?.candidateVersionId === candidate.currentVersion.id)
    .map(async (candidate) => {
      const link = await getAgentProposalExperimentLink(candidate.id);
      const experiment = link ? (state.experiments || []).find((item) => item.id === link.experimentId) : null;
      return {
        candidateId: candidate.id,
        candidateVersionId: candidate.currentVersion.id,
        objective: candidate.currentVersion.content.objective,
        variable: candidate.currentVersion.content.experiment?.change?.variable,
        proposalHash: candidate.currentVersion.content.proposalHash,
        experimentId: link?.experimentId || null,
        experimentStatus: experiment?.status || null
      };
    }));
  const approvedAnalyses = await Promise.all(detail.candidates
    .filter((candidate) => candidate.artifactType === "result-analysis" && candidate.currentVersion
      && detail.scientificCandidateApprovals.some((approval) => approval.candidateId === candidate.id
        && approval.candidateVersionId === candidate.currentVersion.id
        && approval.approvalType === "result-analysis" && approval.status === "approved"))
    .map(async (candidate) => {
      const handoff = await getScientificRunHandoffByAnalysisVersion(candidate.currentVersion.id);
      return {
        candidateId: candidate.id,
        candidateVersionId: candidate.currentVersion.id,
        experimentResultId: candidate.currentVersion.content.experimentResultId,
        classification: candidate.currentVersion.content.classification,
        hypothesisImpact: candidate.currentVersion.content.hypothesisImpact,
        nextAction: candidate.currentVersion.content.nextAction,
        targetRunId: handoff?.targetRunId || null
      };
    }));
  return {
    runId,
    projectId: detail.run.projectId,
    researchMode: detail.run.researchMode,
    currentStage: detail.workflowStages.find((stage) => !["completed", "cancelled"].includes(stage.status)) || null,
    hypotheses: (state.hypotheses || [])
      .filter((hypothesis) => hypothesis.status !== "retired")
      .map((hypothesis) => ({ id: hypothesis.id, title: hypothesis.title, statement: hypothesis.statement, status: hypothesis.status, confidence: hypothesis.confidence })),
    approvedProposals,
    approvedAnalyses,
    experimentResults: (state.experimentResults || [])
      .filter((result) => result.researcherConfirmed === true && result.provenance?.recordContract !== 'measurement-result-v1')
      .map((result) => ({
        id: result.id,
        experimentId: result.experimentId,
        summary: result.summary,
        hypothesisOutcome: result.hypothesisOutcome,
        reactionOutcome: result.reactionOutcome,
        evidenceId: result.evidenceId,
        reactionId: result.reactionId,
        observedAt: result.observedAt
      }))
  };
}

export async function ensureApprovedProposalExperiment({ runId, projectId, candidate, approval }, dependencies = {}) {
  if (approval?.status !== "approved" || approval.approvalType !== "experiment-proposal") return null;
  if (candidate?.runId !== runId || candidate.artifactType !== "experiment-proposal" || !candidate.currentVersion) {
    throw new Error("Approved Experiment Proposal binding is invalid");
  }
  if (approval.candidateVersionId !== candidate.currentVersion.id) {
    throw new Error("Experiment plan requires the exact approved Proposal Candidate Version");
  }
  const findLink = dependencies.getLink || getAgentProposalExperimentLink;
  const existing = await findLink(candidate.id);
  if (existing) return existing;
  const proposal = candidate.currentVersion.content;
  const researchCandidateId = `CAN-${crypto.randomUUID()}`;
  const experimentId = `EXP-${crypto.randomUUID()}`;
  const state = await (dependencies.loadState || loadState)(projectId);
  const next = (dependencies.registerProposalExperiment || registerApprovedProposalExperiment)(state, {
    candidateId: researchCandidateId,
    experimentId,
    hypothesisId: proposal.hypothesisArtifactId,
    proposalCandidateId: candidate.id,
    proposalCandidateVersionId: candidate.currentVersion.id,
    proposal
  });
  const committed = await (dependencies.commitProposalExperiment || commitAgentProposalExperiment)(next, {
    id: `APE-${crypto.randomUUID()}`,
    runId,
    proposalCandidateId: candidate.id,
    proposalCandidateVersionId: candidate.currentVersion.id,
    experimentId,
    researchCandidateId,
    hypothesisId: proposal.hypothesisArtifactId,
    proposalHash: proposal.proposalHash
  });
  return committed.link;
}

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
    rationale: "Confirm what experiment should be performed and why. Approval does not grant ChemMind execution authority.",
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
  if(result.provenance?.recordContract==='measurement-result-v1')throw new Error('Versioned measurement results require the measurement review workflow; the legacy scalar Run analyzer is not compatible.');
  const analysis = analyzeExperimentResult({
    runId,
    proposalCandidateId: proposalCandidate.id,
    proposal: proposalCandidate.currentVersion.content,
    experimentResultId: result.id,
    observedOutcome: [result.summary, `reaction outcome: ${result.reactionOutcome}`, `hypothesis outcome: ${result.hypothesisOutcome}`].filter(Boolean).join("; "),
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

export async function submitRunProposalExperimentResult(runId, proposalCandidateId, payload, dependencies = {}) {
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  if (!detail.workflowStages?.[5] || detail.workflowStages[5].status !== "ready") throw new Error("Experiment Result entry requires Workflow Stage 6 to be ready");
  const candidate = await (dependencies.getCandidate || getAgentCandidate)(proposalCandidateId);
  if (candidate.runId !== runId || candidate.artifactType !== "experiment-proposal" || !candidate.currentVersion) throw new Error("Experiment Result Proposal binding is invalid");
  const approval = await (dependencies.getProposalApproval || getApprovedScientificCandidateApproval)(proposalCandidateId, "experiment-proposal");
  if (!approval || approval.candidateVersionId !== candidate.currentVersion.id) throw new Error("Experiment Result requires the exact approved Proposal Candidate Version");
  const link = await ensureApprovedProposalExperiment({
    runId,
    projectId: detail.run.projectId,
    candidate,
    approval
  }, dependencies);
  const state = await (dependencies.submitResult || submitExperimentResult)(detail.run.projectId, link.experimentId, payload);
  const experimentResult = state.experimentResults.find((result) => result.experimentId === link.experimentId);
  let analysisCandidate = null;
  let analysisError = null;
  if (payload.autoAnalyze === true && experimentResult) {
    try {
      const analyzed = await (dependencies.createAnalysis || createRunResultAnalysis)(runId, {
        proposalCandidateId,
        experimentResultId: experimentResult.id,
        observedValue: payload.analysis?.observedValue ?? null,
        expectedValue: payload.analysis?.expectedValue ?? null,
        tolerance: payload.analysis?.tolerance ?? null,
        limitations: Array.isArray(payload.analysis?.limitations) ? payload.analysis.limitations : ["Automatically drafted from the exact approved Proposal and researcher-confirmed formal Experiment Result."],
        stepId: candidate.currentVersion.stepId,
        idempotencyKey: `${payload.submissionKey}:auto-analysis`,
        researcherConfirmed: true
      });
      analysisCandidate = analyzed.candidate;
    } catch (error) {
      analysisError = { code: String(error.code || "AUTO_RESULT_ANALYSIS_FAILED"), message: String(error.message || "Automatic Result Analysis failed").slice(0, 1000) };
    }
  }
  return {
    link,
    state,
    experimentResult,
    metrics: state.metrics,
    analysisCandidate,
    analysisError
  };
}

export async function submitExperimentResultWithAgentBridge(projectId, experimentId, payload, dependencies = {}) {
  const findLink = dependencies.getLinkByExperiment || getAgentProposalExperimentLinkByExperiment;
  const link = await findLink(projectId, experimentId);
  if (!link) return (dependencies.submitResult || submitExperimentResult)(projectId, experimentId, payload);
  if (link.projectId !== projectId || link.experimentId !== experimentId) {
    throw new Error("Experiment Result Agent Run binding is invalid");
  }
  const limitations = [
    "Automatically drafted from the exact approved Proposal and researcher-confirmed formal Experiment Result."
  ];
  if (/simulat(?:ed|ion)|software[- ]test|not a real experiment/i.test(String(payload.summary || ""))) {
    limitations.push("The recorded measurements are explicitly marked as simulated software-test data and are not evidence of a physical experiment.");
  }
  const submitted = await (dependencies.submitRunResult || submitRunProposalExperimentResult)(
    link.runId,
    link.proposalCandidateId,
    {
      ...payload,
      autoAnalyze: true,
      analysis: {
        observedValue: payload.analysis?.observedValue ?? payload.reaction?.yieldPercent ?? null,
        expectedValue: payload.analysis?.expectedValue ?? null,
        tolerance: payload.analysis?.tolerance ?? null,
        limitations: Array.isArray(payload.analysis?.limitations) && payload.analysis.limitations.length
          ? payload.analysis.limitations
          : limitations
      }
    }
  );
  return submitted.state;
}

export async function createNextRunFromAnalysis(sourceRunId, analysisCandidateId, payload) {
  const input = validateScientificRunHandoffInput(payload);
  const source = await getAgentRun(sourceRunId);
  if (source.run.status !== "completed") throw new Error("Scientific handoff requires a completed source Run");
  const candidate = await getAgentCandidate(analysisCandidateId);
  if (candidate.runId !== sourceRunId || candidate.artifactType !== "result-analysis" || !candidate.currentVersion) throw new Error("Scientific handoff Analysis binding is invalid");
  const approval = await getApprovedScientificCandidateApproval(analysisCandidateId, "result-analysis");
  if (!approval || approval.candidateVersionId !== candidate.currentVersion.id) throw new Error("Scientific handoff requires the exact approved Result Analysis Version");
  const existing = await getScientificRunHandoffByAnalysisVersion(candidate.currentVersion.id);
  if (existing) return { handoff: existing, targetRun: await getAgentRun(existing.targetRunId), created: false };
  const analysis = candidate.currentVersion.content;
  const provider = await getModelProviderStatus();
  const targetRun = await createAgentRun(source.run.projectId, {
    researchBriefId: source.run.researchBriefId,
    researchBriefVersion: source.run.researchBriefVersion,
    workflowProtocolId: source.run.workflowProtocolId,
    workflowProtocolVersion: source.run.workflowProtocolVersion,
    runInstruction: input.researcherInstruction,
    idempotencyKey: `scientific-next-run:${candidate.currentVersion.id}`,
    budget: source.run.budget
  }, provider);
  const handoff = await recordScientificRunHandoff({
    sourceRunId,
    targetRunId: targetRun.run.id,
    projectId: source.run.projectId,
    analysisCandidateId,
    analysisCandidateVersionId: candidate.currentVersion.id,
    experimentResultId: analysis.experimentResultId,
    suggestedNextAction: analysis.nextAction,
    researcherInstruction: input.researcherInstruction,
    reason: input.reason,
    researcherConfirmed: input.researcherConfirmed
  });
  return { handoff, targetRun: await getAgentRun(targetRun.run.id), created: true };
}
