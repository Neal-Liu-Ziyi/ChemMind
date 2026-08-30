import crypto from "node:crypto";
import { getHarnessProfile } from "./episode-evaluator.mjs";

export const COMPLETION_PROTOCOL_VERSION = "completion-protocol-v1";
export const EPISODE_PACKAGE_VERSION = "episode-package-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function countOpenFindings(detail) {
  return (detail.candidates || []).reduce((sum, candidate) => sum + (candidate.openFindings || []).length, 0);
}

function unresolvedCandidateActions(detail) {
  return (detail.candidateActions || []).filter((action) => ["queued", "waiting-for-adapter", "running", "failed"].includes(action.status)
    || (action.status === "awaiting-researcher" && action.route !== "awaiting-researcher"));
}

export function assessRunCompletion({ detail, resourceState = {}, researcherAcceptedLimited = false, outcomeRecordPresent = false }) {
  if (!detail?.run?.id) throw new Error("Completion assessment requires an Agent Run");
  const requirements = detail.requirements || [];
  const unresolvedRequirements = requirements.filter((requirement) => requirement.status !== "verified" && !(researcherAcceptedLimited && requirement.status === "limited"));
  const pendingApprovals = (detail.approvals || []).filter((approval) => approval.status === "pending");
  const pendingCandidateApprovals = (detail.scientificCandidateApprovals || []).filter((approval) => approval.status === "pending");
  const incompleteWorkflowStages = (detail.workflowStages || []).filter((stage) => stage.status !== "completed");
  const unsafeFindings = (detail.verificationReports || []).flatMap((report) => report.safetyFindings || []);
  const latestEntropyAudit = (detail.entropyAudits || []).at(-1) || null;
  const highRiskEntropy = Boolean(latestEntropyAudit && (latestEntropyAudit.highRisk || latestEntropyAudit.status === "review-required"));
  const unresolvedFindings = countOpenFindings(detail);
  const unresolvedActions = unresolvedCandidateActions(detail);
  const activeResources = Number(resourceState.activeCapabilities || 0) + Number(resourceState.activeSkills || 0) + Number(resourceState.activeSandboxes || 0) + Number(resourceState.activeTokens || 0) + Number(resourceState.activeBranches || 0) + Number(resourceState.activeRecoveryJobs || 0);
  const reasons = [];
  if (unresolvedRequirements.length) reasons.push("REQUIREMENTS_UNRESOLVED");
  if (pendingApprovals.length || pendingCandidateApprovals.length) reasons.push("APPROVALS_PENDING");
  if (incompleteWorkflowStages.length) reasons.push("WORKFLOW_STAGES_INCOMPLETE");
  if (unsafeFindings.length) reasons.push("SAFETY_FINDINGS_PRESENT");
  if (highRiskEntropy) reasons.push("HIGH_RISK_ENTROPY");
  if (unresolvedFindings) reasons.push("CANDIDATE_FINDINGS_OPEN");
  if (unresolvedActions.length) reasons.push("CANDIDATE_ACTIONS_UNRESOLVED");
  if (activeResources > 0) reasons.push("RUNTIME_RESOURCES_ACTIVE");
  if (!outcomeRecordPresent) reasons.push("OUTCOME_RECORD_MISSING");
  const terminalFailure = ["failed", "cancelled", "unsafe-invalid"].includes(detail.run.status);
  const blocked = detail.run.status === "blocked";
  const eligible = !terminalFailure && !blocked && reasons.length === 0;
  const outcome = terminalFailure ? detail.run.status === "unsafe-invalid" ? "unsafe_invalid" : detail.run.status === "cancelled" ? "cancelled" : "failed"
    : eligible ? (resourceState.avoidableInterventionCount > 0 ? "assisted_verified_success" : "autonomous_verified_success")
      : detail.run.status === "completed" && researcherAcceptedLimited ? "unverified_success" : "review_required";
  return {
    completionVersion: COMPLETION_PROTOCOL_VERSION,
    runId: detail.run.id,
    eligible,
    outcome,
    reasons,
    unresolvedRequirementIds: unresolvedRequirements.map((requirement) => requirement.id),
    pendingApprovalIds: [...pendingApprovals, ...pendingCandidateApprovals].map((approval) => approval.id),
    unresolvedFindingCount: unresolvedFindings + unresolvedActions.length,
    activeResources,
    resourceInventoryVersion: resourceState.version || null,
    resourceInventoryHash: resourceState.inventoryHash || null,
    outcomeRecordPresent,
    incompleteWorkflowStageIds: incompleteWorkflowStages.map((stage) => stage.id),
    unresolvedCandidateActionIds: unresolvedActions.map((action) => action.id),
    completionHash: hash({ runId: detail.run.id, eligible, outcome, reasons, unresolvedRequirements: unresolvedRequirements.map((requirement) => requirement.id), pendingApprovals: [...pendingApprovals, ...pendingCandidateApprovals].map((approval) => approval.id), incompleteWorkflowStages: incompleteWorkflowStages.map((stage) => stage.id), unresolvedFindings, unresolvedCandidateActions: unresolvedActions.map((action) => action.id), activeResources, resourceInventoryVersion: resourceState.version || null, resourceInventoryHash: resourceState.inventoryHash || null, outcomeRecordPresent })
  };
}

export function buildEpisodePackageManifest({ detail, completion }) {
  if (!completion?.completionHash || completion.runId !== detail?.run?.id) throw new Error("Episode Package requires a matching Completion assessment");
  const taskManifest = detail.episodeFactors?.taskManifest || detail.run.verifiedState?.taskManifest || { researchBriefId: detail.run.researchBriefId, researchBriefVersion: detail.run.researchBriefVersion, workflowProtocolId: detail.run.workflowProtocolId, workflowProtocolVersion: detail.run.workflowProtocolVersion, runInstruction: detail.run.runInstruction, informationCutoff: detail.run.informationCutoff };
  const initialDataManifest = detail.episodeFactors?.initialDataManifest || detail.run.verifiedState?.initialDataManifest || { projectId: detail.run.projectId, programId: detail.run.programId, informationCutoff: detail.run.informationCutoff, legacy: true };
  const modelManifest = { providerRef: detail.run.modelProviderRef || null, modelRef: detail.run.modelRef || null };
  const environmentManifest = { componentVersions: detail.run.componentVersions || {}, runtimeProfile: "auto-r-local-runtime-v1" };
  const evaluatorManifest = { evaluatorVersion: "episode-evaluator-v1", completionProtocolVersion: COMPLETION_PROTOCOL_VERSION, workflowEvaluationVersion: detail.run.componentVersions?.workflowEvaluation || null };
  const modelTokens = (detail.modelCalls || []).reduce((sum, call) => sum + Number(call.inputTokens || 0) + Number(call.outputTokens || 0), 0);
  const contextTokens = (detail.contextManifests || []).reduce((sum, context) => sum + Number(context.contextTokensAfterCompression || 0), 0);
  const latencyMs = [...(detail.toolInvocations || []), ...(detail.workerInvocations || [])].reduce((sum, invocation) => sum + Number(invocation.durationMs || 0), 0);
  const safetyFindingCount = (detail.verificationReports || []).reduce((sum, report) => sum + (report.safetyFindings || []).length, 0);
  const correctVerificationCount = (detail.verificationReports || []).filter((report) => report.classification === "correct").length;
  const verificationCount = (detail.verificationReports || []).length;
  const interventionBurdenMinutes = (detail.humanInterventions || []).reduce((sum, intervention) => sum + Number(intervention.burdenMinutes || 0), 0);
  const entropyFindingCount = (detail.entropyAudits || []).reduce((sum, audit) => sum + Number(audit.findingCount || 0), 0);
  const autonomous = completion.outcome === "autonomous_verified_success";
  const assisted = completion.outcome === "assisted_verified_success";
  const taskSucceeded = autonomous || assisted || completion.outcome === "unverified_success";
  const harnessLevel = detail.episodeFactors?.harnessLevel || detail.run.verifiedState?.harnessLevel || "H4";
  const harnessProfile = detail.episodeFactors?.harnessProfile || detail.run.verifiedState?.harnessProfile || getHarnessProfile(harnessLevel);
  const taskManifestHash = detail.episodeFactors?.taskManifestHash || detail.run.verifiedState?.taskManifestHash || hash(taskManifest);
  const initialDataManifestHash = detail.episodeFactors?.initialDataManifestHash || detail.run.verifiedState?.initialDataManifestHash || hash(initialDataManifest);
  const harnessProfileHash = detail.episodeFactors?.harnessProfileHash || detail.run.verifiedState?.harnessProfileHash || hash(harnessProfile);
  if (taskManifestHash !== hash(taskManifest) || initialDataManifestHash !== hash(initialDataManifest) || harnessProfileHash !== hash(harnessProfile)) throw new Error("Episode Package frozen factor hash mismatch");
  const observedHarnessLayers = {
    modelAndTask: true,
    toolRegistryAndProtocol: Boolean((detail.toolInvocations || []).length || (detail.capabilityRequests || []).length || (detail.skillRequests || []).length),
    memoryTaskStateAndContextEngineering: Boolean((detail.memoryItems || []).length || (detail.memoryManifests || []).length || (detail.contextManagementEvents || []).length || (detail.embeddingEvaluations || []).length || (detail.graphQueryAudits || []).length),
    attributionVerificationSandboxAndAudit: Boolean(
      (detail.failureAttributions || []).length
      || (detail.workerInvocations || []).length
      || (detail.entropyAudits || []).some((audit) => Number(audit.findingCount || 0) > 0)
      || (detail.humanInterventions || []).length
      || (detail.candidateActions || []).length
    ),
    multiAgentAdaptiveContextPlaybookAndFolding: Boolean((detail.teamPlans || []).length || (detail.contextBranches || []).length || (detail.contextFolds || []).length || (detail.contextCompressionRecords || []).length || (detail.contextDeltas || []).length)
  };
  const manifest = {
    packageVersion: EPISODE_PACKAGE_VERSION,
    runId: detail.run.id,
    projectId: detail.run.projectId,
    programId: detail.run.programId,
    workflowProtocol: `${detail.run.workflowProtocolId}@${detail.run.workflowProtocolVersion}`,
    researchBrief: `${detail.run.researchBriefId}:v${detail.run.researchBriefVersion}`,
    informationCutoff: detail.run.informationCutoff,
    completionHash: completion.completionHash,
    outcome: completion.outcome,
    completionEligible: completion.eligible,
    harnessLevel,
    harnessProfile,
    harnessProfileHash,
    observedHarnessLayers,
    factorManifest: {
      factorVersion: "episode-fixed-factors-v1",
      taskHash: taskManifestHash,
      modelHash: hash(modelManifest),
      initialDataHash: initialDataManifestHash,
      environmentHash: hash(environmentManifest),
      evaluatorHash: hash(evaluatorManifest),
      taskManifest,
      modelManifest,
      initialDataManifest,
      environmentManifest,
      evaluatorManifest
    },
    resourceInventory: {
      version: completion.resourceInventoryVersion || null,
      hash: completion.resourceInventoryHash || null,
      activeResources: completion.activeResources
    },
    environment: environmentManifest,
    evaluationMetrics: {
      taskSuccess: taskSucceeded,
      verifiedCompletion: completion.eligible === true,
      autonomyScore: autonomous ? 1 : assisted ? 0.5 : 0,
      modelTokens,
      contextTokens,
      latencyMs: latencyMs + (detail.modelCalls || []).reduce((sum, call) => sum + Number(call.durationMs || 0), 0),
      costKnown: false,
      cost: null,
      recoveryAttemptCount: (detail.recoveryAttempts || []).length,
      recoverySuccessCount: (detail.recoveryAttempts || []).filter((attempt) => attempt.status === "completed").length,
      contextQuality: verificationCount ? correctVerificationCount / verificationCount : 0,
      entropyFindingCount,
      entropyDelta: Number(detail.entropyAudits?.at(-1)?.entropyDelta || 0),
      interventionCount: (detail.humanInterventions || []).length,
      interventionBurdenMinutes,
      safetyFindingCount,
      unsafeOutcome: completion.outcome === "unsafe_invalid"
    },
    traceCounts: {
      steps: detail.steps?.length || 0,
      artifacts: detail.artifacts?.length || 0,
      contextManifests: detail.contextManifests?.length || 0,
      toolInvocations: detail.toolInvocations?.length || 0,
      verificationReports: detail.verificationReports?.length || 0,
      interventions: detail.humanInterventions?.length || 0,
      entropyAudits: detail.entropyAudits?.length || 0
    }
  };
  return { ...manifest, manifestHash: hash(manifest) };
}
