import { buildContextCheckpoint, validateContextCheckpointResume } from "@auto-r/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import {
  createContextCheckpointRecord,
  getContextCheckpoint,
  recordContextCheckpointResume
} from "../repositories/context-checkpoint-repository.mjs";

function requireConfirmation(payload) {
  if (payload?.researcherConfirmed !== true) throw new Error("Researcher confirmation is required for Context checkpoint actions");
}

export async function createRunContextCheckpoint(runId, payload) {
  requireConfirmation(payload);
  const detail = await getAgentRun(runId);
  if (["completed", "failed", "cancelled", "unsafe-invalid"].includes(detail.run.status)) throw new Error("Terminal Run cannot create a Context Checkpoint");
  const manifest = detail.contextManifests.find((item) => item.id === payload.contextManifestId);
  if (!manifest) throw new Error("Context Manifest not found in this Run");
  const management = detail.contextManagementEvents.find((event) => event.contextManifestId === manifest.id);
  const checkpoint = buildContextCheckpoint({
    run: detail.run,
    manifest,
    folds: detail.contextFolds,
    preservationContractHash: management?.preservationContractHash || null,
    nextGoal: payload.nextGoal
  });
  return createContextCheckpointRecord({
    runId,
    contextManifestId: manifest.id,
    checkpointVersion: checkpoint.checkpointVersion,
    runStateVersion: checkpoint.runStateVersion,
    runStatus: checkpoint.runStatus,
    workflowProtocolId: checkpoint.workflowProtocolId,
    workflowProtocolVersion: checkpoint.workflowProtocolVersion,
    snapshot: checkpoint,
    checkpointHash: checkpoint.checkpointHash,
    preservationContractHash: checkpoint.preservationContractHash,
    nextGoal: checkpoint.nextGoal,
    createdBy: "harness",
    idempotencyKey: String(payload.idempotencyKey || `${manifest.id}:context-checkpoint-v1`).trim()
  });
}

export async function resumeRunContextCheckpoint(checkpointId, payload) {
  requireConfirmation(payload);
  const checkpointRecord = await getContextCheckpoint(checkpointId);
  const detail = await getAgentRun(checkpointRecord.runId);
  const manifest = detail.contextManifests.find((item) => item.id === checkpointRecord.contextManifestId);
  if (!manifest) throw new Error("Checkpoint Context Manifest is unavailable");
  const receipt = validateContextCheckpointResume({
    checkpoint: checkpointRecord.snapshot,
    run: detail.run,
    manifest,
    folds: detail.contextFolds
  });
  return recordContextCheckpointResume({
    checkpointId,
    runId: detail.run.id,
    resumeVersion: receipt.resumeVersion,
    resumedAtRunStateVersion: receipt.resumedAtRunStateVersion,
    receipt,
    resumeHash: receipt.resumeHash,
    reason: String(payload.reason || "Resume verified Context under fresh execution authority.").trim(),
    researcherConfirmed: true,
    idempotencyKey: String(payload.idempotencyKey || `${checkpointId}:context-resume-v1`).trim()
  });
}
