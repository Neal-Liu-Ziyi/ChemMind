import { curateContextDelta, mergeContextDelta } from "@auto-r/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import {
  createAgentPlaybookItem,
  listAgentPlaybookItems
} from "../repositories/agent-playbook-repository.mjs";
import {
  appendContextDeltaEvent,
  createContextDelta,
  getContextDelta,
  listContextDeltas
} from "../repositories/context-delta-repository.mjs";

async function assertScope({ targetScopeType, targetScopeId, getRun = getAgentRun }) {
  if (targetScopeType === "run") {
    const detail = await getRun(targetScopeId);
    return { runId: targetScopeId, projectId: detail.run.projectId, programId: detail.run.programId };
  }
  if (targetScopeType === "program") return { programId: targetScopeId };
  if (targetScopeType === "project") return { projectId: targetScopeId };
  return {};
}

export async function proposeContextDelta(payload, dependencies = {}) {
  const delta = curateContextDelta(payload);
  const scope = await (dependencies.assertScope || assertScope)({ targetScopeType: delta.targetScopeType, targetScopeId: delta.targetScopeId, getRun: dependencies.getRun || getAgentRun });
  return (dependencies.createDelta || createContextDelta)({
    ...delta,
    ...scope,
    createdByReflectorId: delta.createdByReflectorId,
    idempotencyKey: payload.idempotencyKey || `context-delta:${delta.deltaHash}`
  });
}

export async function applyContextDelta(deltaId, payload = {}, dependencies = {}) {
  const delta = await (dependencies.getDelta || getContextDelta)(deltaId);
  if (delta.status !== "candidate") throw new Error("Only a candidate Context Delta can be applied");
  if (payload.researcherConfirmed !== true) {
    const error = new Error("Researcher confirmation is required to apply a Context Delta");
    error.code = "CONTEXT_DELTA_RESEARCHER_CONFIRMATION_REQUIRED";
    throw error;
  }
  const existingItems = await (dependencies.listItems || listAgentPlaybookItems)({ scopeType: delta.targetScopeType, scopeId: delta.targetScopeId, status: "active" });
  const merge = mergeContextDelta({ delta, existingItems });
  if (merge.action === "duplicate") {
    return (dependencies.appendEvent || appendContextDeltaEvent)({ deltaId, eventType: "duplicate", payload: { targetPlaybookItemId: merge.targetPlaybookItemId, reasonCode: merge.reasonCode }, researcherConfirmed: true, createdBy: "researcher", idempotencyKey: payload.idempotencyKey || `${delta.id}:duplicate` });
  }
  if (merge.action !== "apply" || delta.operation !== "add") {
    return (dependencies.appendEvent || appendContextDeltaEvent)({ deltaId, eventType: "rejected", payload: { reasonCode: "CONTEXT_DELTA_OPERATION_NOT_CONNECTED", operation: delta.operation }, researcherConfirmed: true, createdBy: "researcher", idempotencyKey: payload.idempotencyKey || `${delta.id}:rejected` });
  }
  const evidence = delta.evidence || {};
  const scope = await (dependencies.assertScope || assertScope)({ targetScopeType: delta.targetScopeType, targetScopeId: delta.targetScopeId, getRun: dependencies.getRun || getAgentRun });
  const itemResult = await (dependencies.createItem || createAgentPlaybookItem)({
    scopeType: delta.targetScopeType,
    scopeId: delta.targetScopeId,
    ...scope,
    category: delta.category,
    content: delta.candidateContent,
    applicability: delta.applicability,
    nonApplicability: delta.nonApplicability,
    counterexamples: [],
    sourceProjectIds: evidence.projectIds || [],
    sourceRunIds: evidence.runIds || [],
    sourceEventIds: evidence.eventIds || [],
    sourceArtifactIds: evidence.artifactIds || [],
    sourceSpanIds: evidence.sourceSpanIds || [],
    supportingRecordIds: evidence.recordIds || [],
    privacyClass: delta.targetScopeType === "program" ? "de-identified" : delta.targetScopeType === "project" ? "project" : "private",
    confidence: delta.confidence,
    trustLevel: "researcher-confirmed",
    status: "active",
    researcherConfirmed: true,
    createdBy: "researcher",
    idempotencyKey: `${delta.id}:playbook-item`
  });
  return (dependencies.appendEvent || appendContextDeltaEvent)({ deltaId, eventType: "applied", payload: { playbookItemId: itemResult.item?.id || itemResult.id, operation: delta.operation }, researcherConfirmed: true, createdBy: "researcher", idempotencyKey: payload.idempotencyKey || `${delta.id}:applied` });
}

export async function getContextDeltaList(input = {}) {
  return { deltas: await listContextDeltas(input) };
}
