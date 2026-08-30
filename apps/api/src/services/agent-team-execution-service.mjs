import crypto from "node:crypto";
import { buildMultiAgentHandoff, mergeMultiAgentFindings, verifyMultiAgentMerge } from "@auto-r/agent";
import { validateTeamCancellationInput, validateTeamExecutionInput, validateTeamRetryInput } from "@auto-r/contracts/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import {
  appendAgentTeamEvent,
  createAgentTeamAttemptReceipt,
  createAgentTeamCancellationRequest,
  createAgentTeamHandoff,
  createAgentTeamMergeVerification,
  createAgentTeamRetryDecision,
  createAgentTeamReturn,
  getAgentTeamPlan
} from "../repositories/agent-team-repository.mjs";
import { executeProductionTeamWorker } from "./agent-team-worker-service.mjs";

const activeExecutions = new Map();

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;

function boundedConcurrency(value, max) {
  const count = Number(value || max);
  if (!Number.isInteger(count) || count < 1 || count > max) throw new Error("Team execution concurrency is invalid");
  return count;
}

function latestReturnsByTask(plan) {
  const result = new Map();
  for (const returned of plan.returns || []) result.set(returned.taskId, returned);
  return result;
}

function statusFromError(error, signal) {
  if (signal?.aborted || ["TEAM_WORKER_CANCELLED", "AGENTIC_LEXICAL_BRANCH_ABORTED"].includes(error?.code)) return "cancelled";
  if (String(error?.code || "").includes("BLOCKED")) return "blocked";
  return "failed";
}

export async function executeAgentTeamPlan(planId, payload = {}, dependencies = {}) {
  const input = validateTeamExecutionInput(payload);
  let plan = await (dependencies.getPlan || getAgentTeamPlan)(planId);
  const detail = await (dependencies.getRun || getAgentRun)(plan.runId);
  if (detail.run.status !== "planned" || detail.run.verifiedState.planApproved !== true) {
    const error = new Error("Team execution requires a researcher-approved planned Run");
    error.code = "TEAM_RUN_NOT_READY";
    throw error;
  }
  if (["completed", "cancelled", "unsafe-invalid"].includes(plan.status)) return { plan, replayed: true };
  const selectedTaskKeys = input.taskKeys.length ? new Set(input.taskKeys) : null;
  const tasks = plan.tasks.filter((task) => !selectedTaskKeys || selectedTaskKeys.has(task.taskKey)).slice(0, Number(plan.plan.maxWorkers || plan.tasks.length));
  if (!tasks.length || (selectedTaskKeys && tasks.length !== selectedTaskKeys.size)) throw new Error("Team execution Task selection is invalid");
  const retryDecision = input.retryDecisionId ? plan.retryDecisions.find((decision) => decision.id === input.retryDecisionId) : null;
  if (input.retryDecisionId && (!retryDecision || tasks.length !== 1 || retryDecision.taskId !== tasks[0].id)) throw new Error("Team retry execution is not bound to its exact Decision");
  const maxWorkers = boundedConcurrency(Math.min(Number(plan.plan.maxWorkers || tasks.length), tasks.length), tasks.length);
  const controller = dependencies.abortController || new AbortController();
  if (activeExecutions.has(planId)) {
    const error = new Error("Team Plan already has an active execution");
    error.code = "TEAM_EXECUTION_ALREADY_ACTIVE";
    throw error;
  }
  activeExecutions.set(planId, controller);
  const eventType = retryDecision ? "task-retrying" : "running";
  await (dependencies.appendEvent || appendAgentTeamEvent)({ planId, runId: plan.runId, taskId: retryDecision?.taskId || null, eventType, payload: { taskKeys: tasks.map((task) => task.taskKey), maxWorkers, planHash: plan.planHash, retryDecisionId: retryDecision?.id || null }, createdBy: plan.supervisorAgentId, idempotencyKey: `${input.idempotencyKey}:${eventType}` });
  const workerExecutor = dependencies.workerExecutor || executeProductionTeamWorker;
  const results = [];
  let cursor = 0;
  const worker = async () => {
    while (cursor < tasks.length) {
      const task = tasks[cursor++];
      const priorAttempts = (plan.attempts || []).filter((attempt) => attempt.taskId === task.id);
      const attemptNumber = priorAttempts.length + 1;
      if (attemptNumber > 5) throw new Error("Team Task retry budget is exhausted");
      const strategyHash = retryDecision ? retryDecision.decisionHash : hash({ strategy: "initial", objective: task.objective });
      const objective = retryDecision?.revisedObjective || task.objective;
      await (dependencies.appendEvent || appendAgentTeamEvent)({ planId, taskId: task.id, runId: plan.runId, eventType: "task-running", payload: { taskKey: task.taskKey, attemptNumber, strategyHash }, createdBy: task.workerRole, idempotencyKey: `${input.idempotencyKey}:task-running:${task.taskKey}` });
      const handoffTask = retryDecision ? { ...task, status: "planned" } : task;
      const handoff = buildMultiAgentHandoff({ plan: plan.plan, task: handoffTask, sourceArtifactIds: task.inputRefs.filter((ref) => !String(ref).includes(":p")), sourceSpanIds: task.inputRefs.filter((ref) => String(ref).includes(":p")), memoryIds: task.sharedMemoryIds, knownUnknowns: retryDecision ? [`Retry Decision ${retryDecision.id} permits attempt ${attemptNumber} only.`] : [], conflicts: [], returnArtifact: { type: task.outputSchema, schemaVersion: task.outputSchema } });
      await (dependencies.createHandoff || createAgentTeamHandoff)({ planId, taskId: task.id, runId: plan.runId, handoff, handoffHash: handoff.handoffHash, createdBy: plan.supervisorAgentId, idempotencyKey: `${input.idempotencyKey}:handoff:${task.taskKey}` });
      let returned;
      let errorCode = null;
      try {
        returned = await workerExecutor({ plan, task, run: detail.run, signal: controller.signal, attemptNumber, revisedObjective: retryDecision?.revisedObjective || null });
        if (!returned?.returnArtifact || returned.returnArtifact.type !== task.outputSchema || returned.returnArtifact.schemaVersion !== task.outputSchema) throw new Error("Worker Return Artifact does not match the Task Schema");
        if (!["completed", "partial"].includes(returned.status)) throw new Error("Production Team Worker returned an invalid success status");
      } catch (error) {
        errorCode = String(error?.code || "TEAM_WORKER_FAILED");
        const status = statusFromError(error, controller.signal);
        returned = { status, returnArtifact: { type: task.outputSchema, schemaVersion: task.outputSchema }, sourceArtifactIds: [], sourceSpanIds: [], claims: [], unknowns: [errorCode], conflicts: [], contextManifestId: null, sandboxIds: [], toolInvocationIds: [], workerInvocationIds: [], returnHash: hash({ taskId: task.taskKey, attemptNumber, status, errorCode }) };
      }
      const persistedReturn = await (dependencies.createReturn || createAgentTeamReturn)({ planId, taskId: task.id, runId: plan.runId, status: returned.status, returnArtifact: returned.returnArtifact, sourceArtifactIds: returned.sourceArtifactIds || [], sourceSpanIds: returned.sourceSpanIds || [], findings: returned.claims || [], unknowns: returned.unknowns || [], conflicts: returned.conflicts || [], returnHash: returned.returnHash || hash(returned), createdBy: task.workerRole, idempotencyKey: `${input.idempotencyKey}:return:${task.taskKey}` });
      const receiptBody = { planId, taskId: task.id, attemptNumber, status: returned.status, strategyHash, objectiveHash: hash(objective), contextManifestId: returned.contextManifestId || null, returnId: persistedReturn.returnRecord.id, sandboxIds: returned.sandboxIds || [], toolInvocationIds: returned.toolInvocationIds || [], workerInvocationIds: returned.workerInvocationIds || [], errorCode };
      await (dependencies.createAttempt || createAgentTeamAttemptReceipt)({ ...receiptBody, runId: plan.runId, receiptHash: hash(receiptBody), idempotencyKey: `${input.idempotencyKey}:attempt:${task.taskKey}` });
      results.push({ taskId: task.taskKey, status: returned.status, returnRecord: persistedReturn.returnRecord });
    }
  };
  try {
    await Promise.all(Array.from({ length: maxWorkers }, () => worker()));
    plan = await (dependencies.getPlan || getAgentTeamPlan)(planId);
    const latestByTask = latestReturnsByTask(plan);
    const latestReturns = plan.tasks.map((task) => latestByTask.get(task.id)).filter(Boolean);
    const merged = mergeMultiAgentFindings({ plan: plan.plan, findings: latestReturns.map((returned) => ({ taskId: returned.taskKey, sourceArtifactIds: returned.sourceArtifactIds, sourceSpanIds: returned.sourceSpanIds, claims: returned.findings, unknowns: returned.unknowns, conflicts: returned.conflicts, status: returned.status })) });
    const verification = verifyMultiAgentMerge({ planRecord: plan, returns: latestReturns, merge: merged });
    await (dependencies.createMergeVerification || createAgentTeamMergeVerification)({ planId, runId: plan.runId, mergeHash: merged.mergeHash, returnIds: latestReturns.map((returned) => returned.id), verifierVersion: verification.verifierVersion, status: verification.status, classification: verification.classification, findings: verification.findings, gates: verification.gates, verificationHash: verification.verificationHash, idempotencyKey: `${input.idempotencyKey}:merge-verification` });
    await (dependencies.appendEvent || appendAgentTeamEvent)({ planId, runId: plan.runId, eventType: "verified", payload: { mergeHash: merged.mergeHash, verificationHash: verification.verificationHash, status: verification.status }, payloadHash: verification.verificationHash, createdBy: "verifier-auditor", idempotencyKey: `${input.idempotencyKey}:verified` });
    const terminal = verification.status === "failed" ? "unsafe-invalid" : controller.signal.aborted || latestReturns.some((returned) => returned.status === "cancelled") ? "cancelled" : verification.status === "passed" ? "completed" : "partial";
    await (dependencies.appendEvent || appendAgentTeamEvent)({ planId, runId: plan.runId, eventType: terminal, payload: { taskCount: plan.tasks.length, returnedCount: latestReturns.length, mergeHash: merged.mergeHash, verificationHash: verification.verificationHash }, payloadHash: verification.verificationHash, createdBy: terminal === "unsafe-invalid" ? "verifier-auditor" : plan.supervisorAgentId, idempotencyKey: `${input.idempotencyKey}:terminal` });
    return { plan: await (dependencies.getPlan || getAgentTeamPlan)(planId), merge: merged, verification, results, replayed: false };
  } finally {
    activeExecutions.delete(planId);
  }
}

export async function cancelAgentTeamPlan(planId, payload, dependencies = {}) {
  const input = validateTeamCancellationInput(payload);
  const plan = await (dependencies.getPlan || getAgentTeamPlan)(planId);
  if (["completed", "cancelled", "unsafe-invalid"].includes(plan.status)) return { plan, replayed: true };
  const cancellation = await (dependencies.createCancellation || createAgentTeamCancellationRequest)({ planId, runId: plan.runId, reason: input.reason, researcherConfirmed: true, idempotencyKey: input.idempotencyKey });
  await (dependencies.appendEvent || appendAgentTeamEvent)({ planId, runId: plan.runId, eventType: "cancel-requested", payload: { cancellationRequestId: cancellation.cancellation.id, reason: input.reason }, createdBy: "researcher", idempotencyKey: `${input.idempotencyKey}:requested` });
  activeExecutions.get(planId)?.abort(Object.assign(new Error("Team execution cancelled by researcher"), { code: "TEAM_WORKER_CANCELLED" }));
  await (dependencies.appendEvent || appendAgentTeamEvent)({ planId, runId: plan.runId, eventType: "cancelled", payload: { cancellationRequestId: cancellation.cancellation.id }, createdBy: "harness", idempotencyKey: `${input.idempotencyKey}:cancelled` });
  return { plan: await (dependencies.getPlan || getAgentTeamPlan)(planId), cancellation: cancellation.cancellation, replayed: !cancellation.created };
}

export async function retryAgentTeamTask(planId, payload, dependencies = {}) {
  const input = validateTeamRetryInput(payload);
  const plan = await (dependencies.getPlan || getAgentTeamPlan)(planId);
  if (!["partial", "failed", "blocked"].includes(plan.status)) throw new Error("Only a partial, failed or blocked Team Plan can retry one Task");
  const task = plan.tasks.find((item) => item.taskKey === input.taskKey);
  if (!task) throw new Error("Team retry Task not found");
  const previousReturn = [...plan.returns].reverse().find((returned) => returned.taskId === task.id);
  if (!previousReturn || !["partial", "failed", "blocked", "cancelled"].includes(previousReturn.status)) throw new Error("Team retry requires a non-success terminal Return");
  const attemptNumber = (plan.attempts || []).filter((attempt) => attempt.taskId === task.id).length + 1;
  if (attemptNumber > 5) throw new Error("Team Task retry budget is exhausted");
  const decision = await (dependencies.createRetry || createAgentTeamRetryDecision)({ planId, taskId: task.id, runId: plan.runId, previousReturnId: previousReturn.id, attemptNumber, changedStrategy: input.changedStrategy, revisedObjective: input.revisedObjective, reason: input.reason, researcherConfirmed: true, idempotencyKey: input.idempotencyKey });
  return executeAgentTeamPlan(planId, { taskKeys: [task.taskKey], retryDecisionId: decision.decision.id, idempotencyKey: `${input.idempotencyKey}:execution` }, dependencies);
}
