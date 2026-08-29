import crypto from "node:crypto";
import { scanForSensitiveData } from "./tool-proxy.mjs";

export const CONTEXT_BRANCH_PROTOCOL_VERSION = "context-branch-protocol-v1";
export const CONTEXT_FOLD_VERSION = "context-fold-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function unique(values, max = 100) {
  const result = [...new Set((values || []).filter((value) => typeof value === "string" && value.trim()).map((value) => value.trim()))].sort();
  if (result.length > max) throw new Error(`Context branch reference count exceeds ${max}`);
  return result;
}

export function buildContextBranchTask({ runId, parentStepId, parentContextManifestId, branchItemId, objective, inputRefs = [], allowedSourceSpanIds = [], allowedArtifactIds = [], allowedMemoryIds = [], maxTokens = 1200, maxToolCalls = 0, maxDurationSeconds = 60, outputSchema = "context-branch-return-v1", depth = 1 }) {
  if (!runId || !parentStepId || !parentContextManifestId || !branchItemId || !String(objective || "").trim()) throw new Error("Context Branch Task input is incomplete");
  if (depth !== 1) {
    const error = new Error("Nested Context branches are not allowed");
    error.code = "CONTEXT_BRANCH_DEPTH_EXCEEDED";
    throw error;
  }
  if (!Number.isInteger(maxTokens) || maxTokens < 128 || maxTokens > 8000 || !Number.isInteger(maxToolCalls) || maxToolCalls < 0 || maxToolCalls > 20 || !Number.isInteger(maxDurationSeconds) || maxDurationSeconds < 1 || maxDurationSeconds > 600) throw new Error("Context Branch budget is invalid");
  const task = {
    protocolVersion: CONTEXT_BRANCH_PROTOCOL_VERSION,
    runId,
    parentStepId,
    parentContextManifestId,
    branchItemId,
    objective: String(objective).trim(),
    inputRefs: unique(inputRefs),
    allowedSourceSpanIds: unique(allowedSourceSpanIds),
    allowedArtifactIds: unique(allowedArtifactIds),
    allowedMemoryIds: unique(allowedMemoryIds),
    budget: { maxTokens, maxToolCalls, maxDurationSeconds },
    outputSchema,
    depth: 1,
    sideEffectLevel: "read-only",
    permissionExpansionAllowed: false
  };
  return { ...task, taskHash: hash(task) };
}

export function buildContextBranchReturn({ task, status = "completed", summary, sourceSpanIds = [], artifactIds = [], memoryIds = [], findings = [], unknowns = [], conflicts = [], tokensUsed = 0 }) {
  if (!task?.taskHash || !["completed", "limited", "failed"].includes(status)) throw new Error("Context Branch Return binding is invalid");
  const boundedSummary = String(summary || "").trim();
  if (!boundedSummary || boundedSummary.length > 8000) throw new Error("Context Branch Return summary is invalid");
  if (!Number.isInteger(tokensUsed) || tokensUsed < 0 || tokensUsed > task.budget.maxTokens) throw new Error("Context Branch Return token budget is invalid");
  const returned = {
    protocolVersion: CONTEXT_BRANCH_PROTOCOL_VERSION,
    taskHash: task.taskHash,
    status,
    summary: boundedSummary,
    sourceSpanIds: unique(sourceSpanIds),
    artifactIds: unique(artifactIds),
    memoryIds: unique(memoryIds),
    findings: Array.isArray(findings) ? findings.slice(0, 100) : [],
    unknowns: Array.isArray(unknowns) ? unknowns.slice(0, 100) : [],
    conflicts: Array.isArray(conflicts) ? conflicts.slice(0, 100) : [],
    tokensUsed,
    permissionExpansionRequested: false
  };
  for (const [returnedIds, allowedIds, label] of [
    [returned.sourceSpanIds, task.allowedSourceSpanIds, "Source Span"],
    [returned.artifactIds, task.allowedArtifactIds, "Artifact"],
    [returned.memoryIds, task.allowedMemoryIds, "Memory"]
  ]) {
    const outside = returnedIds.filter((id) => !allowedIds.includes(id));
    if (outside.length) {
      const error = new Error(`Context Branch Return contains unauthorized ${label} references`);
      error.code = "CONTEXT_BRANCH_SCOPE_EXPANSION";
      error.details = { outside };
      throw error;
    }
  }
  const dlp = scanForSensitiveData(returned);
  if (!dlp.safe) {
    const error = new Error("Context Branch Return contains secret-like data");
    error.code = "CONTEXT_BRANCH_SECRET_BLOCKED";
    throw error;
  }
  return { ...returned, returnHash: hash(returned) };
}

export function foldContextBranchReturn({ branchId, branchReturn, preservationContractHash = null }) {
  if (!branchId || !branchReturn?.returnHash || !["completed", "limited"].includes(branchReturn.status)) throw new Error("Only a completed or limited Context Branch Return can be folded");
  const snapshot = {
    foldVersion: CONTEXT_FOLD_VERSION,
    branchId,
    returnHash: branchReturn.returnHash,
    summary: branchReturn.summary,
    sourceSpanIds: branchReturn.sourceSpanIds,
    artifactIds: branchReturn.artifactIds,
    memoryIds: branchReturn.memoryIds,
    findings: branchReturn.findings,
    unknowns: branchReturn.unknowns,
    conflicts: branchReturn.conflicts,
    preservationContractHash,
    rawObservationIncluded: false
  };
  return { ...snapshot, foldHash: hash(snapshot) };
}
