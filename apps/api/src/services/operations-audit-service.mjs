import crypto from "node:crypto";
import { auditEntropy, buildHumanIntervention, deriveEntropyResources, planEntropyCleanup } from "@auto-r/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import {
  createAgentEntropyAudit,
  createAgentHumanIntervention,
  createEntropyCleanupAction,
  getEntropyCleanupActionByIdempotencyKey
} from "../repositories/agent-operations-audit-repository.mjs";
import {
  destroySandboxRecord,
  getRunSecurityStatus,
  PostgresCapabilityTokenStore
} from "../repositories/agent-security-repository.mjs";
import { cancelRecoveryJob, listRecoveryJobs } from "../repositories/recovery-job-repository.mjs";
import {
  releaseLoadedCapabilitiesForRun,
  releaseLoadedSkillsForRun
} from "../repositories/agent-tool-repository.mjs";
import { proposeContextDelta } from "./context-delta-service.mjs";
import { evaluateContextDeltaConflict } from "./context-delta-evaluation-service.mjs";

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
  const recorded = await record({
    ...intervention,
    projectId: detail.run.projectId,
    createdBy: "researcher",
    idempotencyKey: String(payload.idempotencyKey || `intervention:${runId}:${intervention.interventionHash}`).trim()
  });
  let contextDelta = null;
  if (intervention.avoidable && intervention.harnessGap) {
    const proposed = await (dependencies.proposeDelta || proposeContextDelta)({
      targetScopeType: "run",
      targetScopeId: runId,
      lesson: {
        category: "tool-and-harness",
        content: `Improve ${intervention.harnessGap} so researchers do not need to ${intervention.interventionType}.`,
        evidence: { runIds: [runId] },
        applicability: {},
        nonApplicability: ["Harness improvement signal only; not a scientific conclusion."]
      },
      expectedBenefit: "Reduce avoidable researcher burden.",
      risk: "Operational lesson may not generalize.",
      createdByReflectorId: intervention.interventionHash,
      confidence: 0.7,
      idempotencyKey: `intervention-delta:${intervention.interventionHash}`
    });
    contextDelta = proposed.delta || proposed;
    await (dependencies.evaluateConflict || evaluateContextDeltaConflict)(contextDelta.id);
  }
  return { ...recorded, contextDelta };
}

export async function runAutomaticEntropyAudit(runId, dependencies = {}) {
  const [detail, security, recovery] = await Promise.all([
    (dependencies.getRun || getAgentRun)(runId),
    (dependencies.getSecurity || getRunSecurityStatus)(runId),
    (dependencies.getRecovery || listRecoveryJobs)({ runId })
  ]);
  assertRun(detail.run);

  const cleaned = new Set(
    (detail.entropyCleanupActions || []).map((action) => `${action.category}:${action.resourceId}`)
  );
  const derived = deriveEntropyResources({ detail, security, recovery })
    .filter((resource) => !cleaned.has(`${resource.category}:${resource.id}`));
  const latest = detail.entropyAudits?.at(-1) || null;
  const carried = (latest?.findings || [])
    .filter((finding) => finding.inventorySource !== "authoritative-lifecycle"
      && !cleaned.has(`${finding.category}:${finding.resourceId}`))
    .map((finding) => ({
      id: finding.resourceId,
      category: finding.category,
      severity: finding.severity,
      evidenceEventIds: finding.evidenceEventIds,
      recommendedAction: finding.recommendedAction,
      projectId: finding.projectId,
      scope: finding.scope,
      inventorySource: finding.inventorySource || "manual-or-legacy"
    }));
  const resources = [...new Map(
    [...carried, ...derived].map((resource) => [`${resource.category}:${resource.id}`, resource])
  ).values()];
  const signature = JSON.stringify(
    resources.map((resource) => [
      resource.id,
      resource.category,
      resource.severity ?? null,
      resource.recommendedAction ?? null,
      resource.inventorySource || "manual-or-legacy",
      resource.projectId ?? null,
      JSON.stringify(resource.scope ?? null),
      [...new Set(resource.evidenceEventIds || [])].sort()
    ]).sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)))
  );
  const boundaryType = String(dependencies.boundaryType || "manual").trim();
  if (!["manual", "workflow-approval", "completion"].includes(boundaryType)) {
    throw new Error("Unsupported Entropy Audit boundary type");
  }
  const boundaryId = String(dependencies.boundaryId || "current").trim();
  const boundaryRefHash = crypto.createHash("sha256").update(boundaryId).digest("hex");
  const reason = `automatic-inventory:${boundaryType}:sha256:${boundaryRefHash}:${signature}`;
  if (latest?.reason === reason) return { audit: latest, created: false };
  const transitionHash = crypto
    .createHash("sha256")
    .update(`${latest?.auditHash || "initial"}:${boundaryType}:${boundaryRefHash}:${signature}`)
    .digest("hex");

  return recordRunEntropyAudit(runId, {
    resources,
    reason,
    idempotencyKey: `automatic-entropy:${runId}:${transitionHash}`
  }, {
    getRun: async () => detail,
    createAudit: dependencies.createAudit
  });
}

export async function cleanupRunEntropy(runId, payload, dependencies = {}) {
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  assertRun(detail.run);
  if (payload.researcherConfirmed !== true) {
    throw new Error("Researcher confirmation is required for Entropy cleanup");
  }
  const audit = detail.entropyAudits.find((candidate) => candidate.id === payload.auditId);
  const receipt = planEntropyCleanup({
    audit,
    resourceId: payload.resourceId,
    category: payload.category,
    action: payload.action,
    reason: payload.reason,
    researcherConfirmed: true
  });
  const finding = audit.findings.find((candidate) => candidate.resourceId === payload.resourceId
    && candidate.category === receipt.category);
  const idempotencyKey = String(payload.idempotencyKey || "").trim();
  if (!idempotencyKey) throw new Error("Entropy cleanup idempotency key is required");
  const existingCleanup = await (
    dependencies.getCleanupByIdempotencyKey || getEntropyCleanupActionByIdempotencyKey
  )(idempotencyKey);
  if (existingCleanup) {
    if (existingCleanup.runId !== runId
      || existingCleanup.auditId !== audit.id
      || existingCleanup.cleanupHash !== receipt.cleanupHash) {
      throw new Error("Entropy cleanup idempotency key was used with different input");
    }
    return {
      cleanup: existingCleanup,
      created: false,
      nextAudit: detail.entropyAudits.at(-1),
      finding
    };
  }

  if (receipt.action === "release") {
    const capabilityLoad = detail.capabilityLoads.find((load) => load.id === receipt.resourceId);
    const skillLoad = detail.skillLoads.find((load) => load.id === receipt.resourceId);
    if (capabilityLoad) {
      await (dependencies.releaseCapability || releaseLoadedCapabilitiesForRun)({
        runId,
        requestId: capabilityLoad.requestId,
        loadIds: [capabilityLoad.id],
        reason: receipt.reason
      });
    } else if (skillLoad) {
      await (dependencies.releaseSkill || releaseLoadedSkillsForRun)({
        runId,
        requestId: skillLoad.requestId,
        loadIds: [skillLoad.id],
        reason: receipt.reason
      });
    } else {
      throw new Error("Entropy cleanup Load not found");
    }
  } else if (receipt.action === "revoke") {
    const revokeToken = dependencies.revokeToken
      || ((tokenId, reason) => new PostgresCapabilityTokenStore().revoke(tokenId, reason));
    await revokeToken(receipt.resourceId, receipt.reason);
  } else if (receipt.action === "destroy") {
    await (dependencies.destroySandbox || destroySandboxRecord)(receipt.resourceId, receipt.reason);
  } else if (receipt.action === "cancel") {
    await (dependencies.cancelRecovery || cancelRecoveryJob)(
      detail.run.projectId,
      receipt.resourceId,
      receipt.reason
    );
  }

  const result = await (dependencies.recordCleanup || createEntropyCleanupAction)({
    runId,
    auditId: audit.id,
    receipt,
    idempotencyKey
  });
  const next = await (dependencies.reaudit || runAutomaticEntropyAudit)(runId);
  return { ...result, nextAudit: next.audit, finding };
}
