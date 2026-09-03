import { HarnessRuntime, getRolePermissionPolicy } from "@auto-r/agent";
import {
  AgentContractValidationError,
  validateAgentRunInput,
  validateApprovalDecisionInput,
  validateRequirementDecisionInput,
  validateRecoveryDecisionInput,
  validateMemoryAccessGrantInput,
  validateMemoryCandidateInput,
  validateMemoryPromotionInput,
  validateMemoryLifecycleInput,
  validateMemoryRelationInput,
  validateMemoryManifestInput,
  validateMemoryManifestDecisionInput,
  validateMemoryVerificationInput,
  validateUserPreferenceInput,
  validateUserPreferenceRevisionInput,
  validatePromptDeploymentDecisionInput,
  validatePromptEvaluationInput,
  validateEmbeddingProfileDecisionInput,
  validateResearchDraftPromotionInput,
  validateResearcherReactionStructureInput,
  validateRunCancellationInput
} from "@auto-r/contracts/agent";
import {
  PostgresAgentSessionStore,
  createAgentRun,
  getAgentRegistry,
  getAgentRun,
  confirmResearcherReactionStructure,
  listAgentRuns
} from "../repositories/agent-runtime-repository.mjs";
import { getModelProviderStatus } from "./model-provider-config.mjs";
import { promoteApprovedResearchDrafts } from "../repositories/research-state-repository.mjs";
import {
  createAgentMemoryItem,
  createAgentMemoryRelation,
  expireDueAgentMemory,
  grantAgentMemoryAccess,
  forgetUserPreference,
  listUserPreferences,
  listAuthorizedAgentMemory,
  promoteAgentMemoryCandidate,
  rememberUserPreference,
  reviseUserPreference,
  verifyAgentMemoryCandidate,
  transitionAgentMemoryLifecycle
} from "../repositories/agent-memory-repository.mjs";
import {
  decideAgentMemoryManifest
} from "../repositories/agent-memory-manifest-repository.mjs";
import { createRetrievedAgentMemoryManifest } from "./memory-manifest-retrieval-service.mjs";
import { evaluateAgentPromptVersion, getAgentPromptGovernanceStatus, recordAgentPromptDeploymentDecision } from "../repositories/agent-prompt-governance-repository.mjs";
import { executeProjectAgentRun, retrieveLiteratureForAgentRun } from "./agent-execution-service.mjs";
import { auditAgentRunReactionInput } from "./reaction-input-audit-service.mjs";
import {
  getAgentEmbeddingRuntimeStatus,
  recordAgentEmbeddingProfileApproval
} from "../repositories/agent-embedding-repository.mjs";
import { registerConfiguredEmbeddingProfile } from "./embedding-profile-service.mjs";
import {
  createAgentRunEmbeddingEvaluationCase,
  executeAgentRunEmbeddingEvaluation,
  executeAgentRunEmbeddingEvaluationCase,
  executeAgentRunEmbeddingEvaluationSet
} from "./embedding-evaluation-service.mjs";
import { createRunGraphEdge, createRunGraphNode, queryRunGraph } from "./agent-graph-service.mjs";
import { projectAgentRunKnowledgeGraph } from "./agent-graph-projection-service.mjs";
import { createRunAgenticRetrievalPlan } from "./agentic-retrieval-service.mjs";
import { executeAgenticRetrievalPlan } from "./agentic-retrieval-execution-service.mjs";
import { createRunGraphEvaluationCase, executeRunGraphEvaluationCase } from "./graph-evaluation-service.mjs";
import { assertAgenticChannelAvailability, executeAgenticRetrievalBranch } from "./agentic-retrieval-channel-service.mjs";
import { getAgenticRetrievalPlan } from "../repositories/agentic-retrieval-repository.mjs";
import { decideRunRequirement } from "../repositories/requirement-review-repository.mjs";
import { runAutomaticEntropyAudit } from "./operations-audit-service.mjs";
import { getChemistryToolkitInfo } from "@auto-r/chemistry";

const harness = new HarnessRuntime({ sessionStore: new PostgresAgentSessionStore() });

export async function getAgentRuntimeRegistry() {
  return getAgentRegistry();
}

export async function getAgentPromptGovernance() {
  return getAgentPromptGovernanceStatus();
}

export async function evaluateAgentPrompt(roleId, roleVersion, payload) {
  return evaluateAgentPromptVersion(roleId, roleVersion, validatePromptEvaluationInput(payload));
}

export async function decideAgentPromptDeployment(roleId, roleVersion, payload) {
  return recordAgentPromptDeploymentDecision({ roleId, roleVersion, ...validatePromptDeploymentDecisionInput(payload) });
}

export async function getAgentEmbeddingRuntime() {
  const status = await getAgentEmbeddingRuntimeStatus();
  const model = String(process.env.OLLAMA_EMBEDDING_MODEL || "").trim();
  const dimensions = Number(process.env.OLLAMA_EMBEDDING_DIMENSIONS || 0);
  const enabled = String(process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS || "").toLowerCase() === "true";
  return {
    ...status,
    adapter: {
      type: "ollama",
      enabled,
      configured: Boolean(model && Number.isInteger(dimensions) && dimensions >= 2 && dimensions <= 4096),
      baseUrl: String(process.env.OLLAMA_EMBEDDING_BASE_URL || "http://127.0.0.1:11434").replace(/\/+$/, ""),
      model: model || null,
      dimensions: Number.isInteger(dimensions) && dimensions > 0 ? dimensions : null,
      reachable: null
    }
  };
}

export async function decideAgentEmbeddingProfile(profileId, profileVersion, payload) {
  return recordAgentEmbeddingProfileApproval({
    profileId,
    profileVersion,
    ...validateEmbeddingProfileDecisionInput(payload),
    createdBy: "researcher"
  });
}

export async function registerAgentEmbeddingProfile(payload) {
  return registerConfiguredEmbeddingProfile(payload);
}

export async function executeAgentEmbeddingEvaluation(runId, payload) {
  return executeAgentRunEmbeddingEvaluation(runId, payload);
}

export async function createAgentEmbeddingEvaluationCase(runId, payload) {
  return createAgentRunEmbeddingEvaluationCase(runId, payload);
}

export async function executeAgentEmbeddingEvaluationCase(runId, caseId, payload) {
  return executeAgentRunEmbeddingEvaluationCase(runId, caseId, payload);
}

export async function executeAgentEmbeddingEvaluationSet(runId, payload) {
  return executeAgentRunEmbeddingEvaluationSet(runId, payload);
}

export async function createAgentGraphNode(runId, payload) {
  return createRunGraphNode(runId, payload);
}

export async function createAgentGraphEdge(runId, payload) {
  return createRunGraphEdge(runId, payload);
}

export async function queryAgentGraph(runId, payload) {
  return queryRunGraph(runId, payload);
}

export async function projectAgentGraph(runId) {
  return projectAgentRunKnowledgeGraph(runId);
}

export async function planAgenticRetrieval(runId, payload) {
  return createRunAgenticRetrievalPlan(runId, payload);
}

export async function executeAgenticRetrieval(planId, payload) {
  const planRecord = await getAgenticRetrievalPlan(planId);
  await assertAgenticChannelAvailability(planRecord.plan, { projectId: planRecord.projectId });
  try {
    return await executeAgenticRetrievalPlan(planId, payload, { branchExecutor: executeAgenticRetrievalBranch });
  } catch (error) {
    if (error?.code === "AGENTIC_CHANNEL_ADAPTER_NOT_CONNECTED") {
      error.code = "AGENTIC_RETRIEVAL_EXECUTION_ADAPTER_NOT_CONNECTED";
      error.message = "Agentic channel adapters are not connected";
    }
    throw error;
  }
}

export async function createAgentGraphEvaluationCase(runId, payload) {
  return createRunGraphEvaluationCase(runId, payload);
}

export async function executeAgentGraphEvaluationCase(runId, caseId, payload) {
  return executeRunGraphEvaluationCase(runId, caseId, payload);
}

export async function getProjectAgentRuns(projectId) {
  return { runs: await listAgentRuns(projectId) };
}

export async function getAgentRunDetail(runId) {
  await expireDueAgentMemory();
  return getAgentRun(runId);
}

export async function getAgentRunMemory(runId, queryInput = {}) {
  const detail = await getAgentRun(runId);
  if (!queryInput.agentId || !queryInput.roleId) {
    return { memoryItems: detail.memoryItems, memoryEvents: detail.memoryEvents, mode: "run-audit" };
  }
  getRolePermissionPolicy(queryInput.roleId);
  const informationCutoff = new Date(queryInput.informationCutoff || detail.run.informationCutoff);
  if (!Number.isFinite(informationCutoff.getTime())) throw new AgentContractValidationError("informationCutoff must be a valid timestamp", "informationCutoff");
  return {
    memoryItems: await listAuthorizedAgentMemory({
      runId,
      projectId: detail.run.projectId,
      programId: detail.run.programId,
      agentId: queryInput.agentId,
      roleId: queryInput.roleId,
      informationCutoff: informationCutoff.toISOString(),
      limit: queryInput.limit || 20
    }),
    memoryEvents: detail.memoryEvents,
    mode: "authorized-context"
  };
}

export async function createAgentRunMemoryCandidate(runId, payload) {
  const detail = await getAgentRun(runId);
  const input = validateMemoryCandidateInput(payload);
  if (input.scopeType === "agent-private" && input.scopeId !== input.ownerAgentId) throw new AgentContractValidationError("Agent-private Memory scope must match ownerAgentId", "scopeId");
  if (input.scopeType === "run-shared" && input.scopeId !== runId) throw new AgentContractValidationError("Run-shared Memory scope must match the current Run", "scopeId");
  if (input.scopeType === "project" && input.scopeId !== detail.run.projectId) throw new AgentContractValidationError("Project Memory scope must match the current Project", "scopeId");
  if (input.createdInStepId && !detail.steps.some((step) => step.id === input.createdInStepId)) throw new AgentContractValidationError("Memory Step must belong to the current Run", "createdInStepId");
  if (input.scopeType === "agent-private" && input.memoryType === "working") {
    const step = detail.steps.find((item) => item.id === input.createdInStepId);
    if (!step || ["completed", "failed", "cancelled", "unsafe-invalid"].includes(step.status)) throw new AgentContractValidationError("Agent-private working Memory requires an active creating Step", "createdInStepId");
  }
  return createAgentMemoryItem({
    ...input,
    createdByAgentId: input.ownerAgentId || "researcher",
    createdInRunId: runId,
    createdInStepId: input.createdInStepId,
    projectId: detail.run.projectId,
    programId: detail.run.programId,
    status: "candidate",
    trustLevel: "agent-derived"
  });
}

export async function verifyAgentMemory(memoryId, payload) {
  return verifyAgentMemoryCandidate({ memoryId, ...validateMemoryVerificationInput(payload) });
}

export async function grantAgentRunMemoryAccess(runId, payload) {
  const detail = await getAgentRun(runId);
  const input = validateMemoryAccessGrantInput({ ...payload, projectId: detail.run.projectId, programId: detail.run.programId });
  return grantAgentMemoryAccess({ ...input, runId });
}

export async function promoteAgentMemory(memoryId, payload) {
  const input = validateMemoryPromotionInput(payload);
  if (input.targetScopeType === "project" && input.projectId !== input.targetScopeId) throw new AgentContractValidationError("Project Memory promotion target must match projectId", "targetScopeId");
  if (input.targetScopeType === "program" && input.programId !== input.targetScopeId) throw new AgentContractValidationError("Program Memory promotion target must match programId", "targetScopeId");
  return promoteAgentMemoryCandidate({ memoryId, ...input });
}

export async function getUserPreferenceMemory() {
  return listUserPreferences("local-researcher");
}

export async function rememberUserPreferenceMemory(payload) {
  return rememberUserPreference({ userScopeId: "local-researcher", ...validateUserPreferenceInput(payload) });
}

export async function reviseUserPreferenceMemory(memoryId, payload) {
  return reviseUserPreference({ memoryId, userScopeId: "local-researcher", ...validateUserPreferenceRevisionInput(payload) });
}

export async function forgetUserPreferenceMemory(memoryId, payload) {
  const input = validateMemoryLifecycleInput({ ...payload, action: "revoke" });
  return forgetUserPreference({ memoryId, userScopeId: "local-researcher", reason: input.reason, researcherConfirmed: true, idempotencyKey: input.idempotencyKey });
}

export async function transitionAgentMemory(memoryId, payload) {
  return transitionAgentMemoryLifecycle({
    memoryId,
    ...validateMemoryLifecycleInput(payload),
    actorId: "researcher"
  });
}

export async function createAgentRunMemoryRelation(runId, payload) {
  const detail = await getAgentRun(runId);
  const input = validateMemoryRelationInput(payload);
  if (input.relationshipType === "supersedes") {
    throw new AgentContractValidationError("Supersedes relationships are created automatically by versioned Memory promotion", "relationshipType");
  }
  return createAgentMemoryRelation({
    ...input,
    runId,
    projectId: detail.run.projectId,
    programId: detail.run.programId
  });
}

export async function createAgentRunMemoryManifest(runId, payload) {
  return createRetrievedAgentMemoryManifest({ runId, ...validateMemoryManifestInput(payload) });
}

export async function decideAgentRunMemoryManifest(manifestId, payload) {
  return decideAgentMemoryManifest({ manifestId, ...validateMemoryManifestDecisionInput(payload) });
}

export async function createProjectAgentRun(projectId, payload) {
  const input = validateAgentRunInput(payload);
  const [provider, chemistryToolkit] = await Promise.all([
    getModelProviderStatus(),
    getChemistryToolkitInfo()
  ]);
  return createAgentRun(projectId, input, { ...provider, chemistryToolkit });
}

export async function planProjectAgentRun(runId) {
  return harness.planRun(runId);
}

export async function executeAgentRun(runId) {
  return executeProjectAgentRun(runId);
}

export async function retrieveAgentRunLiterature(runId, payload) {
  return retrieveLiteratureForAgentRun(runId, payload);
}

export async function auditAgentRunReactionComponents(runId, payload) {
  return auditAgentRunReactionInput(runId, payload);
}

export async function acceptAgentRunRecovery(runId, payload) {
  return harness.sessionStore.acceptRecovery(runId, validateRecoveryDecisionInput(payload));
}

export async function createAgentEvidenceDraft(runId) {
  const detail = await getAgentRun(runId);
  return harness.sessionStore.createEvidenceDraftFromFinding(runId, detail.run.stateVersion);
}

export async function createAgentResearchDrafts(runId) {
  const detail = await getAgentRun(runId);
  return harness.sessionStore.createResearchDraftsFromEvidence(runId, detail.run.stateVersion);
}

export async function promoteAgentResearchDrafts(runId, payload) {
  const detail = await getAgentRun(runId);
  const input = validateResearchDraftPromotionInput(payload);
  return promoteApprovedResearchDrafts(detail.run.projectId, runId, input);
}

export async function confirmAgentResearcherReactionStructure(runId, payload) {
  return confirmResearcherReactionStructure(runId, validateResearcherReactionStructureInput(payload));
}

export async function decideAgentApproval(approvalRequestId, payload, dependencies = {}) {
  const decideApproval = dependencies.decideApproval
    || ((requestId, input) => harness.decideApproval(requestId, input));
  const result = await decideApproval(
    approvalRequestId,
    validateApprovalDecisionInput(payload)
  );
  await (dependencies.auditEntropy || runAutomaticEntropyAudit)(result.run.id, {
    boundaryType: "workflow-approval",
    boundaryId: approvalRequestId
  });
  return (dependencies.getRun || getAgentRun)(result.run.id);
}

export async function decideAgentApprovalByAutopilot(approvalRequestId, payload) {
  if (payload?.decision !== "approved" || payload?.researcherConfirmed !== true || !payload?.autopilotDecisionId) throw new Error("Autopilot approval requires an approved Policy Decision");
  return harness.decideApproval(approvalRequestId, { decision: "approved", reason: payload.reason, researcherConfirmed: true, decidedBy: "harness-autopilot", autopilotDecisionId: payload.autopilotDecisionId });
}

export async function decideAgentRunRequirement(runId, requirementId, payload) {
  return decideRunRequirement({
    runId,
    requirementId,
    ...validateRequirementDecisionInput(payload)
  });
}

export async function cancelProjectAgentRun(runId, payload) {
  return harness.cancelRun(runId, validateRunCancellationInput(payload));
}
