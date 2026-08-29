import crypto from "node:crypto";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CONTEXT_DELTA_VERSION = "context-delta-v1";
export const REFLECTOR_VERSION = "reflector-v1";
export const CURATOR_VERSION = "context-curator-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

export function reflectRunTrajectory({ runId, failures = [], interventions = [], helpfulItems = [], harmfulItems = [] }) {
  if (!runId || !Array.isArray(failures) || !Array.isArray(interventions)) throw new Error("Reflector input is invalid");
  const lessons = [];
  for (const failure of failures.slice(0, 20)) {
    if (!failure?.reason || !failure?.failureType) continue;
    lessons.push({ category: "failure-pattern", content: `When ${failure.failureType} occurs, preserve the diagnostic state before attempting ${failure.nextDiagnosticAction || "recovery"}.`, evidence: { runIds: [runId], eventIds: failure.evidenceEventIds || [] }, applicability: { failureTypes: [failure.failureType] }, nonApplicability: ["Do not apply after an unsafe-invalid classification."], confidence: Math.max(0.1, Math.min(0.9, Number(failure.confidence || 0.5))), reflectorVersion: REFLECTOR_VERSION });
  }
  for (const intervention of interventions.slice(0, 20)) {
    if (!intervention?.avoidable || !intervention.harnessGap) continue;
    lessons.push({ category: "tool-and-harness", content: `Improve ${intervention.harnessGap} so researchers do not need to ${intervention.interventionType}.`, evidence: { runIds: [runId], eventIds: [] }, applicability: {}, nonApplicability: ["This is a Harness improvement signal, not a scientific conclusion."], confidence: 0.7, reflectorVersion: REFLECTOR_VERSION });
  }
  return {
    reflectorVersion: REFLECTOR_VERSION,
    runId,
    lessons,
    helpfulItemIds: [...new Set(helpfulItems)].slice(0, 100),
    harmfulItemIds: [...new Set(harmfulItems)].slice(0, 100),
    reflectionHash: hash({ runId, lessons, helpfulItems, harmfulItems })
  };
}

export function curateContextDelta({ targetScopeType, targetScopeId, operation = "add", targetPlaybookItemId = null, lesson, expectedBenefit, risk, createdByReflectorId, confidence = 0.5 }) {
  if (!lesson?.content || !lesson.category || !targetScopeType || !targetScopeId || !createdByReflectorId) throw new Error("Context Delta input is incomplete");
  if (!["run", "project", "program", "agent-role"].includes(targetScopeType)) throw new Error("Context Delta scope is invalid");
  if (!["add", "clarify", "supersede", "deprecate", "increment-helpful", "increment-harmful", "mark-conflict"].includes(operation)) throw new Error("Context Delta operation is invalid");
  const safe = scanForSensitiveData(lesson);
  if (!safe.safe) {
    const error = new Error("Context Delta contains secret-like content");
    error.code = "CONTEXT_DELTA_SECRET_BLOCKED";
    throw error;
  }
  const normalizedConfidence = Number(confidence);
  if (!Number.isFinite(normalizedConfidence) || normalizedConfidence < 0 || normalizedConfidence > 1) throw new Error("Context Delta confidence is invalid");
  const delta = {
    deltaVersion: CONTEXT_DELTA_VERSION,
    targetScopeType,
    targetScopeId,
    operation,
    targetPlaybookItemId,
    candidateContent: lesson.content,
    category: lesson.category,
    evidence: lesson.evidence || {},
    applicability: lesson.applicability || {},
    nonApplicability: lesson.nonApplicability || [],
    expectedBenefit: String(expectedBenefit || "").trim(),
    risk: String(risk || "").trim(),
    confidence: normalizedConfidence,
    createdByReflectorId,
    curatorVersion: CURATOR_VERSION,
    status: "candidate"
  };
  return { ...delta, deltaHash: hash(delta) };
}

export function mergeContextDelta({ delta, existingItems = [] }) {
  if (!delta?.deltaHash || !Array.isArray(existingItems)) throw new Error("Context Delta merge input is invalid");
  const same = existingItems.find((item) => item.status === "active" && item.category === delta.category && item.content === delta.candidateContent && item.scopeType === delta.targetScopeType && item.scopeId === delta.targetScopeId);
  if (delta.operation === "add" && same) return { action: "duplicate", targetPlaybookItemId: same.id, reasonCode: "CONTEXT_DELTA_DUPLICATE" };
  if (["clarify", "supersede", "deprecate", "mark-conflict"].includes(delta.operation) && !delta.targetPlaybookItemId) throw new Error("Context Delta operation requires a target Playbook Item");
  return { action: delta.operation === "mark-conflict" ? "conflict" : "apply", targetPlaybookItemId: delta.targetPlaybookItemId || null, reasonCode: delta.operation === "add" ? "CONTEXT_DELTA_NEW_ITEM" : "CONTEXT_DELTA_VERSIONED_ITEM" };
}
