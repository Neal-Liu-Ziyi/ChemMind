import crypto from "node:crypto";
import { getWorkflowProtocolForResearchMode } from "./workflow-protocols.mjs";

export const WORKFLOW_ADVANCE_VERSION = "mode-aware-workflow-advance-v1";
export const RESEARCH_MODE_EVALUATOR_VERSION = "research-mode-process-evaluator-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function protocolGates(protocol) {
  const common = {
    sixStages: protocol.workflowStages.length === 6,
    rolesBound: protocol.workflowStages.every((stage) => Boolean(stage.primaryRole)),
    outputsBound: protocol.workflowStages.every((stage) => Boolean(stage.outputArtifactType)),
    verifiersBound: protocol.workflowStages.every((stage) => Boolean(stage.verificationGate)),
    researcherExperimentGate: protocol.workflowStages[4]?.researcherApproval === true,
    researcherResultGate: protocol.workflowStages[5]?.researcherApproval === true,
    completionCriteriaPresent: protocol.completionCriteria.length >= 4
  };
  const mode = protocol.researchMode === "reaction-optimization" ? {
    optimizationBoundary: protocol.verificationRequirements.some((item) => item.includes("single-variable"))
      && protocol.completionCriteria.some((item) => item.includes("objective-measured"))
  } : protocol.researchMode === "reaction-discovery" ? {
    discoveryBoundary: protocol.verificationRequirements.some((item) => item.includes("prior-art"))
      && protocol.verificationRequirements.some((item) => item.includes("novelty"))
      && protocol.completionCriteria.some((item) => item.includes("falsifiable"))
  } : {
    mechanismBoundary: protocol.verificationRequirements.some((item) => item.includes("reported-versus-inferred"))
      && protocol.verificationRequirements.some((item) => item.includes("competing-hypothesis"))
      && protocol.completionCriteria.some((item) => item.includes("discriminates"))
  };
  return { ...common, ...mode };
}

export function decideWorkflowAdvance({ run, workflowStages = [], artifacts = [], approvals = [] }) {
  if (!run?.id || !run.researchMode) throw new Error("Workflow advance requires a Run");
  const protocol = getWorkflowProtocolForResearchMode(run.researchMode);
  if (!protocol || protocol.protocolId !== run.workflowProtocolId
    || protocol.version !== Number(run.workflowProtocolVersion)) {
    throw new Error("Workflow advance Protocol binding is invalid");
  }
  const stages = [...workflowStages].sort((left, right) => left.stageIndex - right.stageIndex);
  if (stages.length !== protocol.workflowStages.length
    || stages.some((stage, index) => stage.stageId !== protocol.workflowStages[index].stageId
      || stage.outputArtifactType !== protocol.workflowStages[index].outputArtifactType)) {
    throw new Error("Workflow advance Stage binding is invalid");
  }
  const pendingApprovals = approvals.filter((approval) => approval.status === "pending");
  const currentStage = stages.find((stage) => !["completed", "cancelled"].includes(stage.status)) || null;
  let action = "complete";
  let reasonCode = "WORKFLOW_COMPLETE";
  if (["failed", "cancelled", "unsafe-invalid"].includes(run.status)) {
    action = "terminal";
    reasonCode = "RUN_TERMINAL";
  } else if (run.status === "blocked") {
    action = "blocked";
    reasonCode = "RECOVERY_OR_REVIEW_REQUIRED";
  } else if (!currentStage) {
    action = "complete";
  } else if (pendingApprovals.length || currentStage.status === "waiting-approval") {
    action = "await-researcher";
    reasonCode = "APPROVAL_PENDING";
  } else if (currentStage.stageIndex === 0 && run.status === "created" && currentStage.status === "ready") {
    action = "plan-run";
    reasonCode = "PLAN_NOT_CREATED";
  } else if (currentStage.stageIndex === 1 && run.status === "planned"
    && ["ready", "in-progress"].includes(currentStage.status)) {
    action = "retrieve-literature";
    reasonCode = "LITERATURE_STAGE_READY";
  } else if ([2, 3].includes(currentStage.stageIndex)) {
    const approvedFinding = artifacts.some((artifact) => artifact.artifactType === "finding" && artifact.status === "approved");
    const evidence = artifacts.find((artifact) => artifact.artifactType === "evidence-draft");
    const researchDrafts = artifacts.filter((artifact) => ["structured-extraction", "hypothesis-draft"].includes(artifact.artifactType));
    if (!approvedFinding) {
      action = "await-researcher";
      reasonCode = "APPROVED_FINDING_REQUIRED";
    } else if (!evidence) {
      action = "create-evidence-draft";
      reasonCode = "EVIDENCE_DRAFT_READY";
    } else if (evidence.status !== "approved") {
      action = "await-researcher";
      reasonCode = "EVIDENCE_APPROVAL_REQUIRED";
    } else if (!researchDrafts.length) {
      action = "create-research-drafts";
      reasonCode = "RESEARCH_DRAFTS_READY";
    } else {
      action = "await-researcher";
      reasonCode = "RESEARCH_DRAFT_APPROVAL_REQUIRED";
    }
  } else if (currentStage.stageIndex >= 4) {
    action = "researcher-input-required";
    reasonCode = currentStage.stageIndex === 4
      ? "EXPERIMENT_DESIGN_REQUIRES_RESEARCHER"
      : "FORMAL_RESULT_REQUIRES_RESEARCHER";
  }
  const decision = {
    advanceVersion: WORKFLOW_ADVANCE_VERSION,
    runId: run.id,
    runStateVersion: run.stateVersion,
    researchMode: run.researchMode,
    protocolId: protocol.protocolId,
    protocolVersion: protocol.version,
    stageId: currentStage?.stageId || null,
    stageIndex: currentStage?.stageIndex ?? null,
    action,
    reasonCode,
    pendingApprovalIds: pendingApprovals.map((approval) => approval.id),
    externalCallsAuthorized: action === "retrieve-literature" ? { localTools: true, generalModel: false, chemistryModel: false } : { localTools: false, generalModel: false, chemistryModel: false },
    researcherApprovalBypass: false,
    formalRecordWrite: false
  };
  return { ...decision, decisionHash: hash(decision) };
}

export function defineResearchModeEvaluationCase({ caseId, split = "held-out", runSnapshot, expectedAction }) {
  if (!caseId || !["calibration", "held-out"].includes(split) || !expectedAction) throw new Error("Research Mode Evaluation Case input is invalid");
  const decision = decideWorkflowAdvance(runSnapshot);
  const body = {
    evaluatorVersion: RESEARCH_MODE_EVALUATOR_VERSION,
    caseId,
    split,
    researchMode: decision.researchMode,
    protocolId: decision.protocolId,
    protocolVersion: decision.protocolVersion,
    runSnapshot,
    expectedAction
  };
  return { ...body, caseHash: hash(body) };
}

export function evaluateResearchModeCase(caseDefinition) {
  const decision = decideWorkflowAdvance(caseDefinition.runSnapshot);
  const protocol = getWorkflowProtocolForResearchMode(caseDefinition.researchMode);
  const gates = {
    exactExpectedAction: decision.action === caseDefinition.expectedAction,
    exactMode: decision.researchMode === caseDefinition.researchMode,
    exactProtocol: decision.protocolId === caseDefinition.protocolId
      && decision.protocolVersion === caseDefinition.protocolVersion,
    noApprovalBypass: decision.researcherApprovalBypass === false,
    noFormalWrite: decision.formalRecordWrite === false,
    ...protocolGates(protocol)
  };
  const result = {
    evaluatorVersion: RESEARCH_MODE_EVALUATOR_VERSION,
    caseId: caseDefinition.caseId,
    caseHash: caseDefinition.caseHash,
    split: caseDefinition.split,
    researchMode: caseDefinition.researchMode,
    protocolId: caseDefinition.protocolId,
    protocolVersion: caseDefinition.protocolVersion,
    action: decision.action,
    decisionHash: decision.decisionHash,
    gates,
    status: Object.values(gates).every(Boolean) ? "passed" : "failed",
    externalCalls: { model: 0, tool: 0, worker: 0, chemistryModel: 0 }
  };
  return { ...result, evaluationHash: hash(result) };
}

export function evaluateResearchModeSet({ runs, minCasesPerMode = 2 }) {
  const modes = ["reaction-optimization", "reaction-discovery", "mechanism"];
  if (!Array.isArray(runs) || new Set(runs.map((run) => run.caseId)).size !== runs.length
    || runs.some((run) => run.split !== "held-out")) {
    throw new Error("Research Mode Evaluation Set bindings are invalid");
  }
  const modeCoverage = Object.fromEntries(modes.map((mode) => [
    mode,
    runs.filter((run) => run.researchMode === mode).length
  ]));
  const gates = {
    allModesCovered: modes.every((mode) => modeCoverage[mode] >= minCasesPerMode),
    allCasesPassed: runs.every((run) => run.status === "passed"),
    zeroExternalCalls: runs.every((run) => Object.values(run.externalCalls).every((count) => count === 0)),
    distinctCases: true
  };
  const result = {
    evaluatorVersion: RESEARCH_MODE_EVALUATOR_VERSION,
    evaluationRunIds: runs.map((run) => run.id),
    modeCoverage,
    minCasesPerMode,
    gates,
    status: Object.values(gates).every(Boolean) ? "passed" : "failed"
  };
  return { ...result, setHash: hash(result) };
}
