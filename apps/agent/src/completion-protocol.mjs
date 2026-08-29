import crypto from "node:crypto";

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

export function assessRunCompletion({ detail, resourceState = {}, researcherAcceptedLimited = false, outcomeRecordPresent = false }) {
  if (!detail?.run?.id) throw new Error("Completion assessment requires an Agent Run");
  const requirements = detail.requirements || [];
  const unresolvedRequirements = requirements.filter((requirement) => requirement.status !== "verified" && !(researcherAcceptedLimited && requirement.status === "limited"));
  const pendingApprovals = (detail.approvals || []).filter((approval) => approval.status === "pending");
  const pendingCandidateApprovals = (detail.scientificCandidateApprovals || []).filter((approval) => approval.status === "pending");
  const incompleteWorkflowStages = (detail.workflowStages || []).filter((stage) => stage.status !== "completed");
  const unsafeFindings = (detail.verificationReports || []).flatMap((report) => report.safetyFindings || []);
  const highRiskEntropy = (detail.entropyAudits || []).some((audit) => audit.highRisk || audit.status === "review-required");
  const unresolvedFindings = countOpenFindings(detail);
  const activeResources = Number(resourceState.activeCapabilities || 0) + Number(resourceState.activeSkills || 0) + Number(resourceState.activeSandboxes || 0) + Number(resourceState.activeTokens || 0) + Number(resourceState.activeBranches || 0) + Number(resourceState.activeRecoveryJobs || 0);
  const reasons = [];
  if (unresolvedRequirements.length) reasons.push("REQUIREMENTS_UNRESOLVED");
  if (pendingApprovals.length || pendingCandidateApprovals.length) reasons.push("APPROVALS_PENDING");
  if (incompleteWorkflowStages.length) reasons.push("WORKFLOW_STAGES_INCOMPLETE");
  if (unsafeFindings.length) reasons.push("SAFETY_FINDINGS_PRESENT");
  if (highRiskEntropy) reasons.push("HIGH_RISK_ENTROPY");
  if (unresolvedFindings) reasons.push("CANDIDATE_FINDINGS_OPEN");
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
    unresolvedFindingCount: unresolvedFindings,
    activeResources,
    resourceInventoryVersion: resourceState.version || null,
    resourceInventoryHash: resourceState.inventoryHash || null,
    outcomeRecordPresent,
    incompleteWorkflowStageIds: incompleteWorkflowStages.map((stage) => stage.id),
    completionHash: hash({ runId: detail.run.id, eligible, outcome, reasons, unresolvedRequirements: unresolvedRequirements.map((requirement) => requirement.id), pendingApprovals: [...pendingApprovals, ...pendingCandidateApprovals].map((approval) => approval.id), incompleteWorkflowStages: incompleteWorkflowStages.map((stage) => stage.id), unresolvedFindings, activeResources, resourceInventoryVersion: resourceState.version || null, resourceInventoryHash: resourceState.inventoryHash || null, outcomeRecordPresent })
  };
}

export function buildEpisodePackageManifest({ detail, completion, environment = {}, traceCounts = {} }) {
  if (!completion?.completionHash || completion.runId !== detail?.run?.id) throw new Error("Episode Package requires a matching Completion assessment");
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
    resourceInventory: {
      version: completion.resourceInventoryVersion || null,
      hash: completion.resourceInventoryHash || null,
      activeResources: completion.activeResources
    },
    environment: {
      modelProviderRef: environment.modelProviderRef || detail.run.modelProviderRef || null,
      modelRef: environment.modelRef || detail.run.modelRef || null,
      harnessVersion: environment.harnessVersion || null,
      migrations: environment.migrations || [],
      embeddingProfile: environment.embeddingProfile || null,
      graphProfile: environment.graphProfile || null,
      chemistryProfile: environment.chemistryProfile || null,
      sandboxProfile: environment.sandboxProfile || null
    },
    traceCounts: {
      steps: detail.steps?.length || 0,
      artifacts: detail.artifacts?.length || 0,
      contextManifests: detail.contextManifests?.length || 0,
      toolInvocations: detail.toolInvocations?.length || 0,
      verificationReports: detail.verificationReports?.length || 0,
      interventions: detail.humanInterventions?.length || 0,
      entropyAudits: detail.entropyAudits?.length || 0,
      ...traceCounts
    }
  };
  return { ...manifest, manifestHash: hash(manifest) };
}
