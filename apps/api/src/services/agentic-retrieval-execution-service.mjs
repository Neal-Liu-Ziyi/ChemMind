import crypto from "node:crypto";
import {
  assessAgenticRetrievalRound,
  buildAgenticHandoff,
  buildAgenticQueryRevision,
  fuseRetrievalCandidates,
  verifyFusedRetrieval,
  scanForSensitiveData
} from "@auto-r/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import {
  appendAgenticRetrievalEvent,
  createAgenticRetrievalOutcome,
  getAgenticRetrievalPlan,
  getAgenticRetrievalOutcomeByIdempotencyKey,
  recordAgenticRetrievalRound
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
  const baseBranches = plan.plan.branches.slice(0, maxWorkers);
  const maxRounds = Number(plan.plan.stopConditions.maxRounds || 3);
  const startedAt = Date.now();
  await (dependencies.appendEvent || appendAgenticRetrievalEvent)({ planId: plan.id, runId: plan.runId, eventType: "started", payload: { branchCount: baseBranches.length, maxRounds, planHash: plan.planHash }, payloadHash: hash({ planHash: plan.planHash, branchCount: baseBranches.length, maxRounds }), createdBy: plan.agentId, idempotencyKey: `${idempotencyKey}:started` });
  const allResults = [];
  const allObservations = [];
  const rounds = [];
  let cumulativeSourceRefs = [];
  let previousQueryHashes = [];
  let cumulativeToolCalls = 0;
  let cumulativeTokens = 0;
  let queryText = plan.plan.queryText;
  let queryHash = plan.queryHash;
  let revision = null;
  let parentRoundId = null;
  let terminalAssessment = null;
  let lastFusion = null;
  let lastFusionAudit = null;
  let lastFusionVerification = null;
  for (let roundNumber = 1; roundNumber <= maxRounds; roundNumber += 1) {
    const remainingToolCalls = plan.plan.stopConditions.maxToolCalls - cumulativeToolCalls;
    const remainingTokens = plan.plan.stopConditions.maxTokens - cumulativeTokens;
    const perBranchToolCalls = Math.max(1, Math.floor(remainingToolCalls / baseBranches.length));
    const perBranchTokens = Math.max(128, Math.floor(remainingTokens / baseBranches.length));
    const branches = baseBranches.map((branch) => ({ ...branch, logicalBranchId: branch.branchId, branchId: `${branch.branchId}-R${String(roundNumber).padStart(2, "0")}`, queryText, maxToolCalls: Math.min(branch.maxToolCalls, perBranchToolCalls), maxTokens: Math.min(branch.maxTokens, perBranchTokens), roundNumber }));
    const results = [];
    let cursor = 0;
    const workerCount = Math.min(maxWorkers, branches.length);
    const worker = async () => {
      while (cursor < branches.length) {
        const branch = branches[cursor++];
        await (dependencies.appendEvent || appendAgenticRetrievalEvent)({ planId: plan.id, runId: plan.runId, branchId: branch.branchId, eventType: "started", payload: { roundNumber, channel: branch.channel, workerRole: branch.workerRole }, payloadHash: hash({ roundNumber, branchId: branch.branchId, channel: branch.channel }), createdBy: plan.agentId, idempotencyKey: `${idempotencyKey}:round:${roundNumber}:branch:${branch.branchId}:started` });
        let result;
        try { result = await branchExecutor({ plan: plan.plan, planRecord: plan, branch, run: detail.run, roundNumber, signal: dependencies.signal || null }); }
        catch (error) {
          await (dependencies.appendEvent || appendAgenticRetrievalEvent)({ planId: plan.id, runId: plan.runId, branchId: branch.branchId, eventType: "failed", payload: { roundNumber, code: error.code || "AGENTIC_BRANCH_FAILED", message: String(error.message || "Branch failed").slice(0, 500) }, payloadHash: hash({ roundNumber, branchId: branch.branchId, code: error.code || "AGENTIC_BRANCH_FAILED" }), createdBy: plan.agentId, idempotencyKey: `${idempotencyKey}:round:${roundNumber}:branch:${branch.branchId}:failed` });
          throw error;
        }
        const observations = (result?.observations || []).map(compactObservation);
        const resultToolCalls = Number(result?.toolCalls || 0);
        const resultTokens = Number(result?.tokens || 0);
        if (!Number.isInteger(resultToolCalls) || resultToolCalls < 0 || resultToolCalls > branch.maxToolCalls || !Number.isInteger(resultTokens) || resultTokens < 0 || resultTokens > branch.maxTokens) {
          const error = new Error("Agentic branch exceeded its allocated Tool or token budget");
          error.code = "AGENTIC_BRANCH_BUDGET_EXCEEDED";
          await (dependencies.appendEvent || appendAgenticRetrievalEvent)({ planId: plan.id, runId: plan.runId, branchId: branch.branchId, eventType: "failed", payload: { roundNumber, code: error.code, allocatedToolCalls: branch.maxToolCalls, allocatedTokens: branch.maxTokens }, payloadHash: hash({ roundNumber, branchId: branch.branchId, code: error.code, allocatedToolCalls: branch.maxToolCalls, allocatedTokens: branch.maxTokens }), createdBy: plan.agentId, idempotencyKey: `${idempotencyKey}:round:${roundNumber}:branch:${branch.branchId}:budget-failed` });
          throw error;
        }
        const handoff = buildAgenticHandoff({ plan: plan.plan, branch, observations, returnArtifact: result?.returnArtifact ? { type: result.returnArtifact.type || "typed-return-artifact" } : null, contextManifestId: result?.contextManifestId || null });
        const compact = { roundNumber, branchId: branch.branchId, logicalBranchId: branch.logicalBranchId, channel: branch.channel, contextManifestId: result?.contextManifestId || null, observations, candidates: compactCandidates(branch.channel, result?.candidates || []), toolCalls: resultToolCalls, tokens: resultTokens, handoff };
        results.push(compact);
        await (dependencies.appendEvent || appendAgenticRetrievalEvent)({ planId: plan.id, runId: plan.runId, branchId: branch.branchId, eventType: "observation", payload: { roundNumber, observationCount: observations.length, sourceRefs: handoff.sourceRefs, handoffHash: handoff.handoffHash, toolCalls: compact.toolCalls, tokens: compact.tokens }, payloadHash: hash({ roundNumber, branchId: branch.branchId, handoffHash: handoff.handoffHash, observations }), createdBy: plan.agentId, idempotencyKey: `${idempotencyKey}:round:${roundNumber}:branch:${branch.branchId}:observation` });
        await (dependencies.appendEvent || appendAgenticRetrievalEvent)({ planId: plan.id, runId: plan.runId, branchId: branch.branchId, eventType: "handoff", payload: { roundNumber, handoffHash: handoff.handoffHash, contextManifestId: handoff.contextManifestId, sourceRefs: handoff.sourceRefs }, payloadHash: handoff.handoffHash, createdBy: plan.agentId, idempotencyKey: `${idempotencyKey}:round:${roundNumber}:branch:${branch.branchId}:handoff` });
      }
    };
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
    const observations = results.flatMap((result) => result.observations);
    const byChannel = Object.fromEntries(["lexical", "dense", "graph", "structure"].map((channel) => [channel, results.filter((result) => result.channel === channel).flatMap((result) => result.candidates)]));
    const fusion = fuseRetrievalCandidates({ ...byChannel, weights: payload.weights || { lexical: 1, dense: 1, graph: 1, structure: 1 }, rankConstant: Number(payload.rankConstant || 60), maxResults: Number(payload.maxResults || 20) });
    const persisted = await (dependencies.persistFusion || createRetrievalFusionAudit)({ runId: plan.runId, projectId: plan.projectId, programId: plan.programId, agentId: plan.agentId, roleId: plan.roleId, informationCutoff: detail.run.informationCutoff, queryHash, channels: [...new Set(results.map((result) => result.channel))], channelCandidateCounts: Object.fromEntries(Object.entries(byChannel).map(([channel, candidates]) => [channel, candidates.length])), weights: payload.weights || { lexical: 1, dense: 1, graph: 1, structure: 1 }, rankConstant: Number(payload.rankConstant || 60), maxResults: Number(payload.maxResults || 20), candidateIds: fusion.candidates.map((candidate) => candidate.memoryId), fusedCandidates: fusion.candidates, sourceRefs: [...new Set(fusion.candidates.flatMap((candidate) => candidate.sourceRefs || []))].sort(), fusionHash: fusion.fusionHash, reason: `Agentic multi-channel retrieval fusion round ${roundNumber}.`, createdBy: plan.agentId, idempotencyKey: `${idempotencyKey}:round:${roundNumber}:fusion` });
    const fusionAudit = persisted.audit || persisted;
    const fusionVerification = verifyFusedRetrieval({ fusion, expectedChannels: plan.plan.channels, minSourceCoverage: 1 });
    const verificationPersisted = await (dependencies.persistFusionVerification || createRetrievalFusionVerification)({ runId: plan.runId, fusionAuditId: fusionAudit.id, verifierVersion: fusionVerification.verifierVersion, classification: fusionVerification.classification, status: fusionVerification.status, findings: fusionVerification.findings, sourceCoverage: fusionVerification.sourceCoverage, expectedChannels: fusionVerification.expectedChannels, observedChannels: fusionVerification.observedChannels, missingChannels: fusionVerification.missingChannels, recommendedRoute: fusionVerification.recommendedRoute, verificationHash: fusionVerification.verificationHash, createdBy: "verifier-auditor", idempotencyKey: `${idempotencyKey}:round:${roundNumber}:fusion-verification` });
    const fusionVerificationRecord = verificationPersisted.verification || verificationPersisted;
    await (dependencies.appendWorkflowStageEvidence || appendRunWorkflowStageEvidence)({ runId: plan.runId, stageIndex: 1, reason: fusionVerification.status === "passed" ? "fusion-verification-passed" : "fusion-verification-failed", verificationIds: [fusionVerificationRecord.id], allowMissing: true });
    cumulativeToolCalls += results.reduce((sum, result) => sum + result.toolCalls, 0);
    cumulativeTokens += results.reduce((sum, result) => sum + result.tokens, 0);
    const assessment = assessAgenticRetrievalRound({ plan: plan.plan, roundNumber, queryHash, previousQueryHashes, previousSourceRefs: cumulativeSourceRefs, observations, fusionVerification, toolCalls: cumulativeToolCalls, tokens: cumulativeTokens, elapsedSeconds: Math.ceil((Date.now() - startedAt) / 1000) });
    const roundPersisted = await (dependencies.recordRound || recordAgenticRetrievalRound)({ planId: plan.id, runId: plan.runId, roundNumber, parentRoundId, planHash: plan.planHash, queryHash, revisionHash: revision?.revisionHash || null, revisionStrategy: revision?.strategy || "initial-query", preservedCriteriaHash: hash({ channels: plan.plan.channels, stopConditions: plan.plan.stopConditions }), fusionAuditId: fusionAudit.id, fusionVerificationId: fusionVerificationRecord.id, assessment, createdBy: plan.agentId, idempotencyKey: `${idempotencyKey}:round:${roundNumber}` });
    const roundRecord = roundPersisted.round || roundPersisted;
    rounds.push(roundRecord);
    allResults.push(...results);
    allObservations.push(...observations);
    cumulativeSourceRefs = assessment.cumulativeSourceRefs;
    terminalAssessment = assessment;
    lastFusion = fusion;
    lastFusionAudit = fusionAudit;
    lastFusionVerification = fusionVerificationRecord;
    if (assessment.action !== "continue") break;
    previousQueryHashes = [...previousQueryHashes, queryHash];
    revision = buildAgenticQueryRevision({ plan: plan.plan, roundNumber: roundNumber + 1, parentQueryHash: queryHash });
    await (dependencies.appendEvent || appendAgenticRetrievalEvent)({ planId: plan.id, runId: plan.runId, eventType: "observation", payload: { roundNumber, continuation: true, revisionHash: revision.revisionHash, nextQueryHash: revision.queryHash, strategy: revision.strategy, preservedCriteriaHash: revision.preservedStopConditionsHash }, payloadHash: revision.revisionHash, createdBy: plan.agentId, idempotencyKey: `${idempotencyKey}:round:${roundNumber}:revision` });
    queryText = revision.queryText;
    queryHash = revision.queryHash;
    parentRoundId = roundRecord.id;
  }
  const outcomeStatus = terminalAssessment?.action === "complete" ? "completed" : "stopped";
  const finalStopReason = terminalAssessment?.stopReason || "max-rounds-reached";
  await (dependencies.appendEvent || appendAgenticRetrievalEvent)({ planId: plan.id, runId: plan.runId, eventType: outcomeStatus === "completed" ? "completed" : "stopped", payload: { stopReason: finalStopReason, roundCount: rounds.length, evidenceCoverage: terminalAssessment?.quality.evidenceCoverage || 0, sourceRefs: cumulativeSourceRefs, fusionVerificationHash: lastFusionVerification?.verificationHash || null }, payloadHash: hash({ assessmentHash: terminalAssessment?.assessmentHash, roundIds: rounds.map((round) => round.id) }), createdBy: plan.agentId, idempotencyKey: `${idempotencyKey}:terminal` });
  const createOutcome = dependencies.createOutcome || createAgenticRetrievalOutcome;
  const outcome = await createOutcome({ planId: plan.id, runId: plan.runId, status: outcomeStatus, stopReason: finalStopReason, observations: allObservations, sourceRefs: cumulativeSourceRefs, toolCalls: cumulativeToolCalls, tokens: cumulativeTokens, elapsedSeconds: terminalAssessment?.cumulativeBudget.elapsedSeconds || 0, evidenceCoverage: terminalAssessment?.quality.evidenceCoverage || 0, roundCount: rounds.length, finalRoundId: rounds.at(-1)?.id || null, outcomeHash: hash({ planHash: plan.planHash, assessmentHashes: rounds.map((round) => round.assessmentHash), results: allResults.map((result) => ({ roundNumber: result.roundNumber, branchId: result.branchId, handoffHash: result.handoff.handoffHash })) }), createdBy: plan.agentId, idempotencyKey });
  return { ...outcome, fusion: lastFusion, fusionAudit: lastFusionAudit, fusionVerification: lastFusionVerification, rounds, branches: allResults.map((result) => ({ roundNumber: result.roundNumber, branchId: result.branchId, handoff: result.handoff })) };
}
