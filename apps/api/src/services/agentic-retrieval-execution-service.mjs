import crypto from "node:crypto";
import {
  assessAgenticRetrievalProgress,
  buildAgenticHandoff,
  fuseRetrievalCandidates,
  verifyFusedRetrieval,
  scanForSensitiveData
} from "@auto-r/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import {
  appendAgenticRetrievalEvent,
  createAgenticRetrievalOutcome,
  getAgenticRetrievalPlan,
  getAgenticRetrievalOutcomeByIdempotencyKey
} from "../repositories/agentic-retrieval-repository.mjs";
import { createRetrievalFusionAudit } from "../repositories/retrieval-fusion-repository.mjs";
import { createRetrievalFusionVerification } from "../repositories/retrieval-fusion-verification-repository.mjs";
import { appendRunWorkflowStageEvidence, beginRunWorkflowStage } from "../repositories/workflow-stage-repository.mjs";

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

function compactCandidates(channel, candidates = []) {
  if (!Array.isArray(candidates) || candidates.length > 200) throw new Error("Agentic branch candidates are invalid");
  return candidates.map((candidate, index) => ({
    id: candidate.memoryId || candidate.nodeId || candidate.id,
    memoryId: candidate.memoryId || null,
    nodeId: candidate.nodeId || null,
    embeddingId: candidate.embeddingId || null,
    rank: Number(candidate.rank || index + 1),
    score: Number(candidate.score || 0),
    sourceRefs: [...new Set(candidate.sourceRefs || [])].slice(0, 50),
    authorized: candidate.authorized !== false,
    lifecycleEligible: candidate.lifecycleEligible !== false,
    cutoffEligible: candidate.cutoffEligible !== false,
    channel
  })).filter((candidate) => candidate.id);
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
  const literatureStage = detail.workflowStages?.[1] || null;
  if (literatureStage && !["ready", "in-progress"].includes(literatureStage.status)) {
    const error = new Error(`Literature Workflow Stage is ${literatureStage.status}; Agentic Retrieval cannot bypass the prior gate`);
    error.code = "WORKFLOW_STAGE_NOT_READY";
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
  await (dependencies.beginWorkflowStage || beginRunWorkflowStage)({
    runId: plan.runId,
    stageIndex: 1,
    reason: "agentic-literature-retrieval-started",
    allowMissing: true
  });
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
      results.push({ branchId: branch.branchId, channel: branch.channel, observations, candidates: compactCandidates(branch.channel, result?.candidates || []), toolCalls: Number(result?.toolCalls || 0), tokens: Number(result?.tokens || 0), handoff });
      await (dependencies.appendEvent || appendAgenticRetrievalEvent)({ planId: plan.id, runId: plan.runId, branchId: branch.branchId, eventType: "observation", payload: { observationCount: observations.length, sourceRefs: handoff.sourceRefs, handoffHash: handoff.handoffHash, toolCalls: results.at(-1).toolCalls, tokens: results.at(-1).tokens }, payloadHash: hash({ branchId: branch.branchId, handoffHash: handoff.handoffHash, observations }), createdBy: plan.agentId, idempotencyKey: `${idempotencyKey}:branch:${branch.branchId}:observation` });
      await (dependencies.appendEvent || appendAgenticRetrievalEvent)({ planId: plan.id, runId: plan.runId, branchId: branch.branchId, eventType: "handoff", payload: { handoffHash: handoff.handoffHash, sourceRefs: handoff.sourceRefs }, payloadHash: handoff.handoffHash, createdBy: plan.agentId, idempotencyKey: `${idempotencyKey}:branch:${branch.branchId}:handoff` });
    }
  };
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  const observations = results.flatMap((result) => result.observations);
  const byChannel = Object.fromEntries(["lexical", "dense", "graph", "structure"].map((channel) => [channel, results.filter((result) => result.channel === channel).flatMap((result) => result.candidates)]));
  const fusion = fuseRetrievalCandidates({ ...byChannel, weights: payload.weights || { lexical: 1, dense: 1, graph: 1, structure: 1 }, rankConstant: Number(payload.rankConstant || 60), maxResults: Number(payload.maxResults || 20) });
  const persistFusion = dependencies.persistFusion || createRetrievalFusionAudit;
  const persisted = await persistFusion({
      runId: plan.runId,
      projectId: plan.projectId,
      programId: plan.programId,
      agentId: plan.agentId,
      roleId: plan.roleId,
      informationCutoff: detail.run.informationCutoff,
      queryHash: plan.queryHash,
      channels: [...new Set(results.map((result) => result.channel))],
      channelCandidateCounts: Object.fromEntries(Object.entries(byChannel).map(([channel, candidates]) => [channel, candidates.length])),
      weights: payload.weights || { lexical: 1, dense: 1, graph: 1, structure: 1 },
      rankConstant: Number(payload.rankConstant || 60),
      maxResults: Number(payload.maxResults || 20),
      candidateIds: fusion.candidates.map((candidate) => candidate.memoryId),
      fusedCandidates: fusion.candidates,
      sourceRefs: [...new Set(fusion.candidates.flatMap((candidate) => candidate.sourceRefs || []))].sort(),
      fusionHash: fusion.fusionHash,
      reason: "Agentic multi-channel retrieval fusion.",
      createdBy: plan.agentId,
      idempotencyKey: `${idempotencyKey}:fusion`
  });
  const fusionAudit = persisted.audit || persisted;
  const fusionVerification = verifyFusedRetrieval({ fusion, expectedChannels: plan.plan.channels, minSourceCoverage: 1 });
  const persistFusionVerification = dependencies.persistFusionVerification || createRetrievalFusionVerification;
  const verificationPersisted = await persistFusionVerification({
    runId: plan.runId,
    fusionAuditId: fusionAudit.id,
    verifierVersion: fusionVerification.verifierVersion,
    classification: fusionVerification.classification,
    status: fusionVerification.status,
    findings: fusionVerification.findings,
    sourceCoverage: fusionVerification.sourceCoverage,
    expectedChannels: fusionVerification.expectedChannels,
    observedChannels: fusionVerification.observedChannels,
    missingChannels: fusionVerification.missingChannels,
    recommendedRoute: fusionVerification.recommendedRoute,
    verificationHash: fusionVerification.verificationHash,
    createdBy: "verifier-auditor",
    idempotencyKey: `${idempotencyKey}:fusion-verification`
  });
  const fusionVerificationRecord = verificationPersisted.verification || verificationPersisted;
  await (dependencies.appendWorkflowStageEvidence || appendRunWorkflowStageEvidence)({
    runId: plan.runId,
    stageIndex: 1,
    reason: fusionVerification.status === "passed" ? "fusion-verification-passed" : "fusion-verification-failed",
    verificationIds: [fusionVerificationRecord.id],
    allowMissing: true
  });
  const progress = assessAgenticRetrievalProgress({
    plan: plan.plan,
    observations,
    elapsedSeconds: Math.ceil((Date.now() - startedAt) / 1000),
    toolCalls: results.reduce((sum, result) => sum + result.toolCalls, 0),
    tokens: results.reduce((sum, result) => sum + result.tokens, 0)
  });
  const finalStopReason = fusionVerification.status === "passed" ? progress.stopReason : "fusion-verification-failed";
  const outcomeStatus = fusionVerification.status !== "passed" || (progress.stopReason && progress.stopReason !== "evidence-coverage-reached") ? "stopped" : "completed";
  await (dependencies.appendEvent || appendAgenticRetrievalEvent)({ planId: plan.id, runId: plan.runId, eventType: outcomeStatus === "stopped" ? "stopped" : "completed", payload: { stopReason: finalStopReason, evidenceCoverage: progress.evidenceCoverage, sourceRefs: progress.sourceRefs, fusionVerificationHash: fusionVerification.verificationHash }, payloadHash: hash({ progress, fusionVerificationHash: fusionVerification.verificationHash }), createdBy: plan.agentId, idempotencyKey: `${idempotencyKey}:terminal` });
  const createOutcome = dependencies.createOutcome || createAgenticRetrievalOutcome;
  const outcome = await createOutcome({ planId: plan.id, runId: plan.runId, status: outcomeStatus, stopReason: finalStopReason, observations, sourceRefs: progress.sourceRefs, toolCalls: progress.toolCalls, tokens: progress.tokens, elapsedSeconds: progress.elapsedSeconds, evidenceCoverage: progress.evidenceCoverage, outcomeHash: hash({ planHash: plan.planHash, progress, fusionVerificationHash: fusionVerification.verificationHash, results: results.map((result) => ({ branchId: result.branchId, handoffHash: result.handoff.handoffHash })) }), createdBy: plan.agentId, idempotencyKey });
  return { ...outcome, fusion, fusionAudit, fusionVerification: fusionVerificationRecord, branches: results.map((result) => ({ branchId: result.branchId, handoff: result.handoff })) };
}
