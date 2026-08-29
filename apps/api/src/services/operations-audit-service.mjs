import { auditEntropy, buildHumanIntervention } from "@auto-r/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import {
  createAgentEntropyAudit,
  createAgentHumanIntervention
} from "../repositories/agent-operations-audit-repository.mjs";

function assertRun(run) {
  if (!run || ["completed", "failed", "cancelled", "unsafe-invalid"].includes(run.status)) throw new Error("Terminal Run cannot receive an Operations Audit");
}

export async function recordRunEntropyAudit(runId, payload = {}, dependencies = {}) {
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  assertRun(detail.run);
  const audit = auditEntropy({ runId, resources: payload.resources || [], baseline: payload.baseline || {}, now: payload.now || new Date().toISOString() });
  const record = dependencies.createAudit || createAgentEntropyAudit;
  return record({
    runId,
    projectId: detail.run.projectId,
    auditVersion: audit.auditVersion,
    findings: audit.findings,
    findingCount: audit.findingCount,
    entropyDelta: audit.entropyDelta,
    status: audit.status,
    highRisk: audit.highRisk,
    auditHash: audit.auditHash,
    reason: String(payload.reason || "Harness entropy audit.").trim(),
    createdBy: "harness",
    idempotencyKey: String(payload.idempotencyKey || `entropy:${runId}:${audit.auditHash}`).trim()
  });
}

export async function recordRunHumanIntervention(runId, payload = {}, dependencies = {}) {
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  assertRun(detail.run);
  const intervention = buildHumanIntervention({ runId, ...payload, researcherConfirmed: true });
  const record = dependencies.createIntervention || createAgentHumanIntervention;
  return record({
    ...intervention,
    projectId: detail.run.projectId,
    createdBy: "researcher",
    idempotencyKey: String(payload.idempotencyKey || `intervention:${runId}:${intervention.interventionHash}`).trim()
  });
}
