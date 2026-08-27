import { HarnessRuntime } from "@auto-r/agent";
import {
  validateAgentRunInput,
  validateApprovalDecisionInput,
  validateRecoveryDecisionInput,
  validateResearchDraftPromotionInput,
  validateRunCancellationInput
} from "@auto-r/contracts/agent";
import {
  PostgresAgentSessionStore,
  createAgentRun,
  getAgentRegistry,
  getAgentRun,
  listAgentRuns
} from "../repositories/agent-runtime-repository.mjs";
import { getModelProviderStatus } from "./model-provider-config.mjs";
import { promoteApprovedResearchDrafts } from "../repositories/research-state-repository.mjs";
import { executeProjectAgentRun, retrieveLiteratureForAgentRun } from "./agent-execution-service.mjs";

const harness = new HarnessRuntime({ sessionStore: new PostgresAgentSessionStore() });

export async function getAgentRuntimeRegistry() {
  return getAgentRegistry();
}

export async function getProjectAgentRuns(projectId) {
  return { runs: await listAgentRuns(projectId) };
}

export async function getAgentRunDetail(runId) {
  return getAgentRun(runId);
}

export async function createProjectAgentRun(projectId, payload) {
  const input = validateAgentRunInput(payload);
  const provider = await getModelProviderStatus();
  return createAgentRun(projectId, input, provider);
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

export async function decideAgentApproval(approvalRequestId, payload) {
  return harness.decideApproval(
    approvalRequestId,
    validateApprovalDecisionInput(payload)
  );
}

export async function cancelProjectAgentRun(runId, payload) {
  return harness.cancelRun(runId, validateRunCancellationInput(payload));
}
