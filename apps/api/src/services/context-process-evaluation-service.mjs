import crypto from "node:crypto";
import { CONTEXT_PROCESS_EVALUATOR_VERSION, evaluateContextProcess } from "@auto-r/agent";
import {
  validateContextProcessEvaluationCaseInput,
  validateContextProcessEvaluationRunInput
} from "@auto-r/contracts/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import {
  createContextProcessEvaluationCaseRecord,
  createContextProcessEvaluationRunRecord,
  getContextProcessEvaluationCase,
  getContextProcessEvaluationRunByIdempotencyKey
} from "../repositories/context-process-evaluation-repository.mjs";

export const CONTEXT_PROCESS_EVALUATION_CASE_VERSION = "context-process-evaluation-case-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function requireRunRecord(records, id, label) {
  const record = records.find((item) => item.id === id);
  if (!record) {
    const error = new Error(`${label} is outside this Run`);
    error.code = "CONTEXT_PROCESS_EVALUATION_SCOPE_MISMATCH";
    throw error;
  }
  return record;
}

function assertSubset(requested, allowed, label) {
  const allowedSet = new Set(allowed);
  const outside = requested.filter((id) => !allowedSet.has(id));
  if (outside.length) {
    const error = new Error(`Context Process Evaluation ${label} ground truth is outside this Run`);
    error.code = "CONTEXT_PROCESS_EVALUATION_GROUND_TRUTH_SCOPE_MISMATCH";
    error.details = { outside };
    throw error;
  }
}

export async function createRunContextProcessEvaluationCase(runId, payload, dependencies = {}) {
  const input = (dependencies.validateCase || validateContextProcessEvaluationCaseInput)(payload);
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  const baseline = requireRunRecord(detail.contextManifests, input.baselineContextManifestId, "Baseline Context Manifest");
  const evaluated = requireRunRecord(detail.contextManifests, input.evaluatedContextManifestId, "Evaluated Context Manifest");
  if (baseline.id === evaluated.id) throw new Error("Context Process Evaluation requires distinct baseline and evaluated Manifests");
  const checkpoint = requireRunRecord(detail.contextCheckpoints, input.checkpointId, "Context Checkpoint");
  for (const foldId of input.expectedFoldIds) requireRunRecord(detail.contextFolds, foldId, "Expected Context Fold");
  const ownedContextIds = [...new Set([
    ...(detail.memoryItems || []).map((item) => item.id),
    ...(detail.artifacts || []).map((item) => item.id),
    ...(detail.contextFolds || []).map((item) => item.id)
  ])];
  const ownedSourceRefs = [...new Set([
    ...(detail.artifacts || []).flatMap((item) => item.sourceSpanIds || []),
    ...(detail.contextManifests || []).flatMap((item) => item.sourceSpanIds || []),
    ...(detail.contextFolds || []).flatMap((item) => item.snapshot?.sourceSpanIds || [])
  ])];
  assertSubset(input.allowedContextIds, ownedContextIds, "allowed Context ID");
  assertSubset(input.allowedSourceRefs, ownedSourceRefs, "allowed Source Ref");
  const definition = {
    caseVersion: CONTEXT_PROCESS_EVALUATION_CASE_VERSION,
    evaluatorVersion: CONTEXT_PROCESS_EVALUATOR_VERSION,
    runId,
    projectId: detail.run.projectId,
    name: input.name,
    split: input.split,
    baselineContextManifestId: baseline.id,
    evaluatedContextManifestId: evaluated.id,
    checkpointId: checkpoint.id,
    baselineContextHash: baseline.contextHash,
    evaluatedContextHash: evaluated.contextHash,
    checkpointHash: checkpoint.checkpointHash,
    expectedRequiredIds: input.expectedRequiredIds,
    expectedSourceRefs: input.expectedSourceRefs,
    allowedContextIds: input.allowedContextIds,
    allowedSourceRefs: input.allowedSourceRefs,
    expectedFoldIds: input.expectedFoldIds,
    thresholds: input.thresholds,
    requireMaskingEvidence: input.requireMaskingEvidence
  };
  return (dependencies.createCase || createContextProcessEvaluationCaseRecord)({
    ...definition,
    definitionHash: hash(definition),
    reason: input.reason,
    createdBy: "researcher",
    idempotencyKey: input.idempotencyKey
  });
}

export async function executeRunContextProcessEvaluationCase(runId, caseId, payload, dependencies = {}) {
  const input = (dependencies.validateRun || validateContextProcessEvaluationRunInput)(payload);
  const evaluationCase = await (dependencies.getCase || getContextProcessEvaluationCase)(caseId);
  if (evaluationCase.runId !== runId || evaluationCase.status !== "active") {
    const error = new Error("Context Process Evaluation Case is not active in this Run");
    error.code = "CONTEXT_PROCESS_EVALUATION_CASE_SCOPE_MISMATCH";
    throw error;
  }
  const existing = await (dependencies.getExisting || getContextProcessEvaluationRunByIdempotencyKey)(input.idempotencyKey);
  if (existing) {
    if (existing.caseId !== caseId || existing.runId !== runId) throw new Error("Context Process Evaluation Run idempotency conflict");
    return { run: existing, created: false };
  }
  const detail = await (dependencies.getRun || getAgentRun)(runId);
  const baseline = requireRunRecord(detail.contextManifests, evaluationCase.baselineContextManifestId, "Baseline Context Manifest");
  const evaluated = requireRunRecord(detail.contextManifests, evaluationCase.evaluatedContextManifestId, "Evaluated Context Manifest");
  const checkpoint = requireRunRecord(detail.contextCheckpoints, evaluationCase.checkpointId, "Context Checkpoint");
  if (baseline.contextHash !== evaluationCase.baselineContextHash || evaluated.contextHash !== evaluationCase.evaluatedContextHash || checkpoint.checkpointHash !== evaluationCase.checkpointHash) {
    const error = new Error("Context Process Evaluation frozen inputs have drifted");
    error.code = "CONTEXT_PROCESS_EVALUATION_INPUT_DRIFT";
    throw error;
  }
  const resumeEvent = detail.contextResumeEvents.find((event) => event.checkpointId === checkpoint.id && event.resumeHash === evaluated.context?.contextResume?.resumeHash) || null;
  const evaluation = (dependencies.evaluate || evaluateContextProcess)({
    caseId,
    baselineManifest: baseline,
    evaluatedManifest: evaluated,
    folds: detail.contextFolds,
    checkpoint,
    resumeEvent,
    expectedRequiredIds: evaluationCase.expectedRequiredIds,
    expectedSourceRefs: evaluationCase.expectedSourceRefs,
    allowedContextIds: evaluationCase.allowedContextIds,
    allowedSourceRefs: evaluationCase.allowedSourceRefs,
    expectedFoldIds: evaluationCase.expectedFoldIds,
    thresholds: evaluationCase.thresholds,
    requireMaskingEvidence: evaluationCase.requireMaskingEvidence
  });
  return (dependencies.createRun || createContextProcessEvaluationRunRecord)({
    caseId,
    runId,
    projectId: detail.run.projectId,
    ...evaluation,
    reason: input.reason,
    createdBy: "researcher",
    idempotencyKey: input.idempotencyKey
  });
}
