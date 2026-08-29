import crypto from "node:crypto";
import {
  assessAgenticRetrievalProgress,
  buildAgenticHandoff,
  scanForSensitiveData
} from "@auto-r/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import {
  appendAgenticRetrievalEvent,
  createAgenticRetrievalOutcome,
  getAgenticRetrievalPlan,
  getAgenticRetrievalOutcomeByIdempotencyKey
} from "../repositories/agentic-retrieval-repository.mjs";

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;

function compactObservation(observation = {}) {
  const compact = {
    sourceRefs: [...new Set((observation.sourceRefs || []).filter((value) => typeof value === "string"))].slice(0, 50),
    coverage: Number(observation.coverage || 0),
    safetyPassed: observation.safetyPassed !== false,
    permissionPassed: observation.permissionPassed !== false,
    toolCalls: Number(observation.toolCalls || 0),
    tokens: Number(observation.tokens || 0),
    returnArtifactType: observation.returnArtifact?.type || null
  };
  if (!Number.isFinite(compact.coverage) || compact.coverage < 0 || compact.coverage > 1) throw new Error("Agentic observation coverage is invalid");
  if (!Number.isInteger(compact.toolCalls) || compact.toolCalls < 0 || !Number.isInteger(compact.tokens) || compact.tokens < 0) throw new Error("Agentic observation budget counters are invalid");
  const dlp = scanForSensitiveData(compact);
  if (!dlp.safe) {
    const error = new Error("Agentic observation contains sensitive data");
    error.code = "AGENTIC_RETRIEVAL_SECRET_BLOCKED";
    throw error;
  }
  return compact;
}

export async function executeAgenticRetrievalPlan(planId, payload = {}, dependencies = {}) {
  const plan = await (dependencies.getPlan || getAgenticRetrievalPlan)(planId);
  const getRun = dependencies.getRun || getAgentRun;
  const detail = await getRun(plan.runId);
  if (detail.run.stateVersion !== plan.runStateVersion || detail.run.status !== "planned") {
    const error = new Error("Agentic Retrieval Plan is stale or its Run is not planned");
    error.code = "AGENTIC_RETRIEVAL_PLAN_STALE";
    throw error;
  }
  const idempotencyKey = payload.idempotencyKey || `agentic-execution:${plan.id}`;
  const existing = await (dependencies.getOutcome || getAgenticRetrievalOutcomeByIdempotencyKey)(idempotencyKey);
  if (existing) {
    if (existing.planId !== plan.id || existing.runId !== plan.runId) {
      const error = new Error("Agentic execution idempotency key is bound to another Plan/Run");
      error.code = "AGENTIC_RETRIEVAL_IDEMPOTENCY_CONFLICT";
      throw error;
    }
    return { outcome: existing, replayed: true };
  }
  const branchExecutor = dependencies.branchExecutor;
  if (typeof branchExecutor !== "function") {
    const error = new Error("Agentic channel Worker adapters are not connected");
    error.code = "AGENTIC_RETRIEVAL_EXECUTION_ADAPTER_NOT_CONNECTED";
    throw error;
  }
  const maxWorkers = plan.plan.stopConditions.maxWorkers;
  const branches = plan.plan.branches.slice(0, maxWorkers);
  const startedAt = Date.now();
  await (dependencies.appendEvent || appendAgenticRetrievalEvent)({ planId: plan.id, runId: plan.runId, eventType: "started", payload: { branchCount: branches.length, planHash: plan.planHash }, payloadHash: hash({ planHash: plan.planHash, branchCount: branches.length }), createdBy: plan.agentId, idempotencyKey: `${idempotencyKey}:started` });
  const results = [];
  let cursor = 0;
  const workerCount = Math.min(maxWorkers, branches.length);
  const worker = async () => {
    while (cursor < branches.length) {
      const branch = branches[cursor++];
      await (dependencies.appendEvent || appendAgenticRetrievalEvent)({ planId: plan.id, runId: plan.runId, branchId: branch.branchId, eventType: "started", payload: { channel: branch.channel, workerRole: branch.workerRole }, payloadHash: hash({ branchId: branch.branchId, channel: branch.channel }), createdBy: plan.agentId, idempotencyKey: `${idempotencyKey}:branch:${branch.branchId}:started` });
      let result;
      try {
        result = await branchExecutor({ plan: plan.plan, planRecord: plan, branch, run: detail.run, signal: dependencies.signal || null });
      } catch (error) {
        await (dependencies.appendEvent || appendAgenticRetrievalEvent)({ planId: plan.id, runId: plan.runId, branchId: branch.branchId, eventType: "failed", payload: { code: error.code || "AGENTIC_BRANCH_FAILED", message: String(error.message || "Branch failed").slice(0, 500) }, payloadHash: hash({ branchId: branch.branchId, code: error.code || "AGENTIC_BRANCH_FAILED" }), createdBy: plan.agentId, idempotencyKey: `${idempotencyKey}:branch:${branch.branchId}:failed` });
        throw error;
      }
      const observations = (result?.observations || []).map(compactObservation);
      const handoff = buildAgenticHandoff({ plan: plan.plan, branch, observations, returnArtifact: result?.returnArtifact ? { type: result.returnArtifact.type || "typed-return-artifact" } : null });
      results.push({ branchId: branch.branchId, observations, toolCalls: Number(result?.toolCalls || 0), tokens: Number(result?.tokens || 0), handoff });
      await (dependencies.appendEvent || appendAgenticRetrievalEvent)({ planId: plan.id, runId: plan.runId, branchId: branch.branchId, eventType: "observation", payload: { observationCount: observations.length, sourceRefs: handoff.sourceRefs, handoffHash: handoff.handoffHash, toolCalls: results.at(-1).toolCalls, tokens: results.at(-1).tokens }, payloadHash: hash({ branchId: branch.branchId, handoffHash: handoff.handoffHash, observations }), createdBy: plan.agentId, idempotencyKey: `${idempotencyKey}:branch:${branch.branchId}:observation` });
      await (dependencies.appendEvent || appendAgenticRetrievalEvent)({ planId: plan.id, runId: plan.runId, branchId: branch.branchId, eventType: "handoff", payload: { handoffHash: handoff.handoffHash, sourceRefs: handoff.sourceRefs }, payloadHash: handoff.handoffHash, createdBy: plan.agentId, idempotencyKey: `${idempotencyKey}:branch:${branch.branchId}:handoff` });
    }
  };
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  const observations = results.flatMap((result) => result.observations);
  const progress = assessAgenticRetrievalProgress({
    plan: plan.plan,
    observations,
    elapsedSeconds: Math.ceil((Date.now() - startedAt) / 1000),
    toolCalls: results.reduce((sum, result) => sum + result.toolCalls, 0),
    tokens: results.reduce((sum, result) => sum + result.tokens, 0)
  });
  const outcomeStatus = progress.stopReason && progress.stopReason !== "evidence-coverage-reached" ? "stopped" : "completed";
  await (dependencies.appendEvent || appendAgenticRetrievalEvent)({ planId: plan.id, runId: plan.runId, eventType: progress.shouldStop ? "stopped" : "completed", payload: { stopReason: progress.stopReason, evidenceCoverage: progress.evidenceCoverage, sourceRefs: progress.sourceRefs }, payloadHash: hash(progress), createdBy: plan.agentId, idempotencyKey: `${idempotencyKey}:terminal` });
  const createOutcome = dependencies.createOutcome || createAgenticRetrievalOutcome;
  const outcome = await createOutcome({ planId: plan.id, runId: plan.runId, status: outcomeStatus, stopReason: progress.stopReason, observations, sourceRefs: progress.sourceRefs, toolCalls: progress.toolCalls, tokens: progress.tokens, elapsedSeconds: progress.elapsedSeconds, evidenceCoverage: progress.evidenceCoverage, outcomeHash: hash({ planHash: plan.planHash, progress, results: results.map((result) => ({ branchId: result.branchId, handoffHash: result.handoff.handoffHash })) }), createdBy: plan.agentId, idempotencyKey });
  return { ...outcome, branches: results.map((result) => ({ branchId: result.branchId, handoff: result.handoff })) };
}
