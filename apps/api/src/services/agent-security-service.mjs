import {
  getAgentSecurityStatus,
  getRunSecurityStatus,
  listSecurityScopeAffectedRunIds,
  listSecurityScopeRevocations,
  revokeSecurityScope
} from "../repositories/agent-security-repository.mjs";
import { validateKillSwitchInput, validateSecurityScopeRevocationInput } from "@auto-r/contracts/agent";
import { detectOsSandbox } from "@auto-r/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import { createRunContextCheckpoint } from "./context-checkpoint-service.mjs";
import { getToolCredentialVaultStatus } from "./tool-credential-vault-service.mjs";

async function securityCheckpointRefs(runIds) {
  const refs = [];
  for (const runId of runIds) {
    const detail = await getAgentRun(runId);
    if (["completed", "failed", "cancelled", "unsafe-invalid"].includes(detail.run.status)) {
      refs.push({ runId, checkpointId: null, status: "not-applicable", reasonCode: "RUN_TERMINAL" });
      continue;
    }
    const manifest = detail.contextManifests?.at(-1) || null;
    if (!manifest) {
      refs.push({ runId, checkpointId: null, status: "not-applicable", reasonCode: "CONTEXT_NOT_ESTABLISHED" });
      continue;
    }
    const existing = detail.contextCheckpoints?.find((item) => item.contextManifestId === manifest.id) || null;
    if (existing) {
      refs.push({ runId, checkpointId: existing.id, status: "preserved", reasonCode: "EXISTING_CHECKPOINT" });
      continue;
    }
    try {
      const created = await createRunContextCheckpoint(runId, {
        contextManifestId: manifest.id,
        nextGoal: "Security recovery requires fresh authorization, Context validation and researcher review.",
        idempotencyKey: `${manifest.id}:security-revocation-checkpoint-v1`,
        researcherConfirmed: true
      });
      refs.push({ runId, checkpointId: created.checkpoint.id, status: "preserved", reasonCode: "SECURITY_CHECKPOINT_CREATED" });
    } catch {
      refs.push({ runId, checkpointId: null, status: "unavailable", reasonCode: "CHECKPOINT_CREATION_FAILED" });
    }
  }
  return refs;
}

export async function getAgentSecurityBoundary() {
  const [status, isolation] = await Promise.all([
    getAgentSecurityStatus(),
    detectOsSandbox()
  ]);
  return {
    ...status,
    boundary: {
      ...status.boundary,
      processIsolationAvailable: isolation.available,
      processIsolationType: isolation.type,
      credentialVault: getToolCredentialVaultStatus()
    },
    revocations: await listSecurityScopeRevocations()
  };
}

export async function getAgentRunSecurityBoundary(runId) {
  return getRunSecurityStatus(runId);
}

export async function activateAgentRunKillSwitch(runId, payload) {
  const input = validateKillSwitchInput(payload);
  const checkpointRefs = await securityCheckpointRefs([runId]);
  await revokeSecurityScope({
    scopeType: "run",
    scopeId: runId,
    reason: input.reason,
    checkpointRefs,
    researcherConfirmed: true,
    idempotencyKey: input.idempotencyKey || `${runId}:run-kill-switch-v2`
  });
  return getRunSecurityStatus(runId);
}

export async function activateSecurityScopeRevocation(payload) {
  const input = validateSecurityScopeRevocationInput(payload);
  const runIds = await listSecurityScopeAffectedRunIds(input.scopeType, input.scopeId);
  const checkpointRefs = await securityCheckpointRefs(runIds);
  return revokeSecurityScope({ ...input, checkpointRefs });
}
