import { curateContextDelta, mergeContextDelta } from "@auto-r/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import {
  appendAgentPlaybookItemEvent,
  createAgentPlaybookItem,
  getAgentPlaybookItem,
  listAgentPlaybookItems
} from "../repositories/agent-playbook-repository.mjs";
import {
  appendContextDeltaEvent,
  createContextDelta,
  getContextDelta,
  listContextDeltas
} from "../repositories/context-delta-repository.mjs";
import { getLatestContextDeltaConflictEvaluation, getLatestContextDeltaEvaluationSet } from "../repositories/context-delta-evaluation-repository.mjs";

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
  const conflict = await (dependencies.getConflict || getLatestContextDeltaConflictEvaluation)(deltaId);
  if (!conflict || conflict.status === "review-required" || conflict.contextCollapseRisk) {
    const error = new Error("Context Delta requires a clear semantic conflict evaluation before application"); error.code = "CONTEXT_DELTA_CONFLICT_REVIEW_REQUIRED"; throw error;
  }
  const evaluationSet = await (dependencies.getEvaluationSet || getLatestContextDeltaEvaluationSet)(deltaId);
  if (!evaluationSet || evaluationSet.status !== "passed") {
    const error = new Error("Context Delta requires a passing held-out Evaluation Set before application"); error.code = "CONTEXT_DELTA_EVALUATION_REQUIRED"; throw error;
  }
  const evidence = delta.evidence || {};
  const scope = await (dependencies.assertScope || assertScope)({ targetScopeType: delta.targetScopeType, targetScopeId: delta.targetScopeId, getRun: dependencies.getRun || getAgentRun });
  const itemInput = {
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
    privacyClass: ["program", "system"].includes(delta.targetScopeType) ? "de-identified" : delta.targetScopeType === "project" ? "project" : "private",
    confidence: delta.confidence,
    trustLevel: "researcher-confirmed",
    status: "active",
    version: 1,
    supersedesItemId: null,
    researcherConfirmed: true,
    createdBy: "researcher",
    idempotencyKey: `${delta.id}:playbook-item`
  };
  const appendItemEvent = dependencies.appendItemEvent || appendAgentPlaybookItemEvent;
  let playbookItemId = delta.targetPlaybookItemId;
  if (delta.operation === "add") {
    const itemResult = await (dependencies.createItem || createAgentPlaybookItem)(itemInput);
    playbookItemId = itemResult.item?.id || itemResult.id;
  } else {
    const target = await (dependencies.getItem || getAgentPlaybookItem)(delta.targetPlaybookItemId);
    if (target.scopeType !== delta.targetScopeType || target.scopeId !== delta.targetScopeId) throw new Error("Context Delta target Playbook Item crosses scope");
    if (["clarify", "supersede"].includes(delta.operation)) {
      const itemResult = await (dependencies.createItem || createAgentPlaybookItem)({ ...itemInput, version: target.version + 1, supersedesItemId: target.id, idempotencyKey: `${delta.id}:playbook-item-v${target.version + 1}` });
      playbookItemId = itemResult.item?.id || itemResult.id;
      await appendItemEvent({ itemId: target.id, eventType: "superseded", payload: { successorItemId: playbookItemId, deltaId: delta.id }, reason: payload.reason, researcherConfirmed: true, createdBy: "researcher", idempotencyKey: `${payload.idempotencyKey}:target-superseded` });
    } else if (delta.operation === "deprecate") {
      await appendItemEvent({ itemId: target.id, eventType: "deprecated", payload: { deltaId: delta.id }, reason: payload.reason, researcherConfirmed: true, createdBy: "researcher", idempotencyKey: `${payload.idempotencyKey}:target-deprecated` });
    } else if (delta.operation === "mark-conflict") {
      await appendItemEvent({ itemId: target.id, eventType: "conflict", payload: { deltaId: delta.id, conflictItemIds: conflict.conflictItemIds }, reason: payload.reason, researcherConfirmed: true, createdBy: "researcher", idempotencyKey: `${payload.idempotencyKey}:target-conflict` });
    } else {
      const eventType = delta.operation === "increment-helpful" ? "helpful" : "harmful";
      await appendItemEvent({ itemId: target.id, eventType, payload: { deltaId: delta.id }, reason: payload.reason, researcherConfirmed: true, createdBy: "researcher", idempotencyKey: `${payload.idempotencyKey}:target-feedback` });
    }
  }
  return (dependencies.appendEvent || appendContextDeltaEvent)({ deltaId, eventType: delta.operation === "mark-conflict" ? "conflict" : "applied", payload: { playbookItemId, operation: delta.operation, conflictEvaluationId: conflict.id, evaluationSetId: evaluationSet.id, evaluationSetHash: evaluationSet.setHash }, researcherConfirmed: true, createdBy: "researcher", idempotencyKey: payload.idempotencyKey || `${delta.id}:applied` });
}

export async function getContextDeltaList(input = {}) {
  return { deltas: await listContextDeltas(input) };
}
