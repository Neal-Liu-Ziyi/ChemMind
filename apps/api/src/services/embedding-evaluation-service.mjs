import crypto from "node:crypto";
import {
  OllamaEmbeddingAdapter,
  canonicalMemoryEmbeddingInput,
  memoryEmbeddingInputHash
} from "@auto-r/agent";
import {
  AgentContractValidationError,
  validateEmbeddingEvaluationInput,
  validateEmbeddingEvaluationCaseInput,
  validateEmbeddingEvaluationSetInput
} from "@auto-r/contracts/agent";
import { getAgentRun } from "../repositories/agent-runtime-repository.mjs";
import {
  createAgentMemoryEmbeddingRecord,
  createAgentEmbeddingEvaluationCase,
  createAgentEmbeddingEvaluationSet,
  getAgentEmbeddingEvaluationCase,
  getAgentEmbeddingEvaluationSetByIdempotencyKey,
  getAgentEmbeddingProfile,
  getAgentEmbeddingProfileEvaluationByIdempotencyKey,
  recordAgentEmbeddingProfileEvaluation
} from "../repositories/agent-embedding-repository.mjs";
import { listAuthorizedAgentMemoryCandidates } from "../repositories/agent-memory-repository.mjs";

const DEFAULT_OLLAMA_BASE_URL = "http://127.0.0.1:11434";

function stableHash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
}

function settings() {
  const baseUrl = String(process.env.OLLAMA_EMBEDDING_BASE_URL || DEFAULT_OLLAMA_BASE_URL).replace(/\/+$/, "");
  const parsed = new URL(baseUrl);
  if (parsed.protocol !== "http:" || parsed.hostname !== "127.0.0.1" || parsed.username || parsed.password || !["", "/"].includes(parsed.pathname)) {
    throw new Error("Embedding Evaluation requires a credential-free literal 127.0.0.1 Ollama origin");
  }
  return {
    baseUrl,
    origin: parsed.origin,
    model: String(process.env.OLLAMA_EMBEDDING_MODEL || "").trim(),
    dimensions: Number(process.env.OLLAMA_EMBEDDING_DIMENSIONS || 0)
  };
}

function assertLocalEndpoint(origin) {
  return async ({ url, method }) => {
    const target = new URL(url);
    if (!["GET", "POST"].includes(method) || !new Set([`${origin}/api/tags`, `${origin}/api/embed`]).has(target.href)) {
      throw new Error("Embedding Evaluation egress is outside the approved loopback endpoints");
    }
  };
}

function evaluationCaseDefinition({ input, detail, candidateMemoryIds, expectedMemoryIds, inputHashes, modelDigest }) {
  return {
    caseId: `run:${detail.run.id}:${input.idempotencyKey}`,
    evaluationKind: "run-memory",
    runId: detail.run.id,
    projectId: detail.run.projectId,
    programId: detail.run.programId,
    agentId: input.agentId,
    roleId: input.roleId,
    informationCutoff: detail.run.informationCutoff,
    queryHash: stableHash(input.queryText),
    candidateMemoryIds,
    expectedMemoryIds,
    inputHashes,
    modelDigest,
    maxResults: input.maxResults,
    minScore: input.minScore
  };
}

export async function executeAgentRunEmbeddingEvaluation(runId, payload, dependencies = {}) {
  const input = validateEmbeddingEvaluationInput(payload);
  const getRun = dependencies.getRun || getAgentRun;
  const detail = await getRun(runId);
  if (detail.run.status !== "planned" || detail.run.verifiedState.planApproved !== true) {
    const error = new Error("Embedding Evaluation requires a researcher-approved planned Run");
    error.code = "EMBEDDING_EVALUATION_RUN_NOT_READY";
    throw error;
  }
  if (String(process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS || "").toLowerCase() !== "true") {
    const error = new Error("Ollama Embedding Evaluation is disabled by feature flag");
    error.code = "EMBEDDING_EVALUATION_DISABLED";
    throw error;
  }
  const getExisting = dependencies.getEvaluation || getAgentEmbeddingProfileEvaluationByIdempotencyKey;
  const existing = await getExisting(input.idempotencyKey);
  if (existing) {
    if (existing.runId !== runId || existing.profileId !== input.profileId || Number(existing.profileVersion) !== input.profileVersion
        || existing.agentId !== input.agentId || existing.roleId !== input.roleId) {
      const error = new Error("Embedding Evaluation idempotency key is bound to another Run/Profile/Agent/Role");
      error.code = "EMBEDDING_EVALUATION_IDEMPOTENCY_CONFLICT";
      throw error;
    }
    return existing;
  }
  const getProfile = dependencies.getProfile || getAgentEmbeddingProfile;
  const profile = await getProfile(input.profileId, input.profileVersion);
  if (profile.status !== "evaluation") {
    const error = new Error("Run-scoped Evaluation requires an evaluation Embedding Profile");
    error.code = "EMBEDDING_EVALUATION_PROFILE_INVALID";
    throw error;
  }
  if (profile.providerType !== "local") {
    const error = new Error("Run-scoped Evaluation currently permits only local Ollama Profiles");
    error.code = "EMBEDDING_EVALUATION_PROVIDER_INVALID";
    throw error;
  }
  const configured = settings();
  if (configured.model !== profile.modelRef || configured.dimensions !== profile.dimensions) {
    const error = new Error("Configured Ollama model or dimensions do not match the exact Evaluation Profile");
    error.code = "EMBEDDING_PROFILE_STALE";
    throw error;
  }
  const adapter = dependencies.adapter || new OllamaEmbeddingAdapter({
    baseUrl: configured.baseUrl,
    model: configured.model,
    dimensions: configured.dimensions,
    enabled: true,
    fetchImplementation: dependencies.fetchImplementation || fetch,
    egressAuthorizer: assertLocalEndpoint(configured.origin)
  });
  const inspected = dependencies.inspectedModel || await adapter.inspectModel();
  const expectedDigest = String(profile.configuration?.modelDigest || "").toLowerCase();
  if (!expectedDigest || inspected.digest !== expectedDigest) {
    const error = new Error("Installed Ollama model digest does not match the registered Evaluation Profile");
    error.code = "EMBEDDING_PROFILE_STALE";
    error.details = { expectedDigest, observedDigest: inspected.digest };
    throw error;
  }
  const listCandidates = dependencies.listCandidates || listAuthorizedAgentMemoryCandidates;
  const authorized = await listCandidates({
    runId,
    projectId: detail.run.projectId,
    programId: detail.run.programId,
    agentId: input.agentId,
    roleId: input.roleId,
    informationCutoff: detail.run.informationCutoff,
    limit: 100
  });
  const byId = new Map(authorized.map((memory) => [memory.id, memory]));
  const unauthorizedIds = input.candidateMemoryIds.filter((memoryId) => !byId.has(memoryId));
  if (unauthorizedIds.length) {
    const error = new AgentContractValidationError("candidateMemoryIds must all be authorized for this Run/Agent/Role/cutoff", "candidateMemoryIds");
    error.details = { unauthorizedIds };
    throw error;
  }
  const queryText = input.queryText.trim();
  const selected = input.candidateMemoryIds.map((memoryId) => byId.get(memoryId));
  const inputHashes = Object.fromEntries(selected.map((memory) => [memory.id, memoryEmbeddingInputHash(memory)]));
  const memoryTexts = selected.map((memory) => JSON.stringify(canonicalMemoryEmbeddingInput(memory)));
  const embed = dependencies.embed || ((embedInputs) => adapter.embed({ inputs: embedInputs }));
  const embeddingResult = await embed([queryText, ...memoryTexts]);
  if (!embeddingResult?.vectors || embeddingResult.vectors.length !== selected.length + 1) {
    throw new Error("Embedding Evaluation provider returned an unexpected batch count");
  }
  const createEmbedding = dependencies.createEmbedding || createAgentMemoryEmbeddingRecord;
  const embeddingRecords = [];
  for (const [index, memory] of selected.entries()) {
    embeddingRecords.push(await createEmbedding({
      memoryId: memory.id,
      profileId: profile.id,
      profileVersion: profile.version,
      vector: embeddingResult.vectors[index + 1],
      createdInRunId: runId,
      createdBy: input.agentId,
      idempotencyKey: `${input.idempotencyKey}:memory:${memory.id}`
    }));
  }
  const candidates = selected.map((memory, index) => ({
    memoryId: memory.id,
    embeddingId: embeddingRecords[index].id,
    vector: embeddingResult.vectors[index + 1],
    text: `${JSON.stringify(memory.content)} ${memory.sourceRefs.join(" ")}`,
    importance: memory.importance,
    sourceRefs: memory.sourceRefs,
    authorized: true,
    lifecycleEligible: ["active", "verified"].includes(memory.effectiveStatus),
    cutoffEligible: !memory.informationCutoff || memory.informationCutoff <= detail.run.informationCutoff
  }));
  const evaluationCase = {
    caseId: `run:${runId}:${input.idempotencyKey}`,
    queryText,
    queryVector: embeddingResult.vectors[0],
    expectedMemoryIds: input.expectedMemoryIds,
    maxResults: input.maxResults,
    minScore: input.minScore,
    candidates
  };
  const definition = evaluationCaseDefinition({
    input,
    detail,
    candidateMemoryIds: input.candidateMemoryIds,
    expectedMemoryIds: input.expectedMemoryIds,
    inputHashes,
    modelDigest: inspected.digest
  });
  const recordEvaluation = dependencies.recordEvaluation || recordAgentEmbeddingProfileEvaluation;
  return recordEvaluation({
    profileId: profile.id,
    profileVersion: profile.version,
    cases: [evaluationCase],
    caseDefinitions: [definition],
    runId,
    projectId: detail.run.projectId,
    programId: detail.run.programId,
    agentId: input.agentId,
    roleId: input.roleId,
    informationCutoff: detail.run.informationCutoff,
    evaluationKind: "run-memory",
    queryHash: definition.queryHash,
    candidateIds: input.candidateMemoryIds,
    expectedMemoryIds: input.expectedMemoryIds,
    inputHashes,
    modelDigest: inspected.digest,
    createdBy: input.agentId,
    idempotencyKey: input.idempotencyKey
  });
}

export async function createAgentRunEmbeddingEvaluationCase(runId, payload, dependencies = {}) {
  const input = (dependencies.validateCase || validateEmbeddingEvaluationCaseInput)(payload);
  const getRun = dependencies.getRun || getAgentRun;
  const detail = await getRun(runId);
  if (detail.run.status !== "planned" || detail.run.verifiedState.planApproved !== true) {
    const error = new Error("Embedding Evaluation Case requires a researcher-approved planned Run");
    error.code = "EMBEDDING_EVALUATION_RUN_NOT_READY";
    throw error;
  }
  const getProfile = dependencies.getProfile || getAgentEmbeddingProfile;
  const profile = await getProfile(input.profileId, input.profileVersion);
  if (profile.status !== "evaluation") {
    const error = new Error("Embedding Evaluation Case requires an evaluation Embedding Profile");
    error.code = "EMBEDDING_EVALUATION_PROFILE_INVALID";
    throw error;
  }
  const listCandidates = dependencies.listCandidates || listAuthorizedAgentMemoryCandidates;
  const authorized = await listCandidates({
    runId,
    projectId: detail.run.projectId,
    programId: detail.run.programId,
    agentId: input.agentId,
    roleId: input.roleId,
    informationCutoff: detail.run.informationCutoff,
    limit: 100
  });
  const byId = new Map(authorized.map((memory) => [memory.id, memory]));
  const unauthorizedIds = input.candidateMemoryIds.filter((memoryId) => !byId.has(memoryId));
  if (unauthorizedIds.length) {
    const error = new AgentContractValidationError("Evaluation Case candidates must all be authorized for this Run/Agent/Role/cutoff", "candidateMemoryIds");
    error.details = { unauthorizedIds };
    throw error;
  }
  const inputHashes = Object.fromEntries(input.candidateMemoryIds.map((memoryId) => [memoryId, memoryEmbeddingInputHash(byId.get(memoryId))]));
  const queryHash = stableHash(input.queryText.trim());
  const createCase = dependencies.createCase || createAgentEmbeddingEvaluationCase;
  return createCase({
    projectId: detail.run.projectId,
    sourceRunId: runId,
    profileId: input.profileId,
    profileVersion: input.profileVersion,
    agentId: input.agentId,
    roleId: input.roleId,
    informationCutoff: detail.run.informationCutoff,
    name: input.name,
    split: input.split,
    queryText: input.queryText.trim(),
    queryHash,
    candidateIds: input.candidateMemoryIds,
    expectedMemoryIds: input.expectedMemoryIds,
    inputHashes,
    sourceRefs: input.sourceRefs,
    reason: input.reason,
    createdBy: input.agentId,
    idempotencyKey: input.idempotencyKey
  });
}

export async function executeAgentRunEmbeddingEvaluationCase(runId, caseId, payload = {}, dependencies = {}) {
  const getCase = dependencies.getCase || getAgentEmbeddingEvaluationCase;
  const evaluationCase = await getCase(caseId);
  if (evaluationCase.sourceRunId !== runId) {
    const error = new Error("Embedding Evaluation Case belongs to another Run");
    error.code = "EMBEDDING_EVALUATION_CASE_SCOPE_MISMATCH";
    throw error;
  }
  if (evaluationCase.status !== "active") {
    const error = new Error("Retired Embedding Evaluation Case cannot run");
    error.code = "EMBEDDING_EVALUATION_CASE_RETIRED";
    throw error;
  }
  const result = await executeAgentRunEmbeddingEvaluation(runId, {
    profileId: evaluationCase.profileId,
    profileVersion: evaluationCase.profileVersion,
    agentId: evaluationCase.agentId,
    roleId: evaluationCase.roleId,
    queryText: evaluationCase.queryText,
    candidateMemoryIds: evaluationCase.candidateIds,
    expectedMemoryIds: evaluationCase.expectedMemoryIds,
    maxResults: payload.maxResults ?? Math.min(10, evaluationCase.candidateIds.length),
    minScore: payload.minScore ?? -1,
    reason: payload.reason || evaluationCase.reason,
    idempotencyKey: payload.idempotencyKey || `case-evaluation:${evaluationCase.id}`,
    researcherConfirmed: true
  }, dependencies);
  return result;
}

export async function executeAgentRunEmbeddingEvaluationSet(runId, payload, dependencies = {}) {
  const input = (dependencies.validateSet || validateEmbeddingEvaluationSetInput)(payload);
  const getRun = dependencies.getRun || getAgentRun;
  const detail = await getRun(runId);
  if (detail.run.status !== "planned" || detail.run.verifiedState.planApproved !== true) {
    const error = new Error("Embedding Evaluation Set requires a researcher-approved planned Run");
    error.code = "EMBEDDING_EVALUATION_RUN_NOT_READY";
    throw error;
  }
  const getExisting = dependencies.getSet || getAgentEmbeddingEvaluationSetByIdempotencyKey;
  const existing = await getExisting(input.idempotencyKey);
  if (existing) {
    if (existing.sourceRunId !== runId || existing.profileId !== input.profileId || Number(existing.profileVersion) !== input.profileVersion) {
      const error = new Error("Embedding Evaluation Set idempotency key is bound to another Run/Profile");
      error.code = "EMBEDDING_EVALUATION_IDEMPOTENCY_CONFLICT";
      throw error;
    }
    return existing;
  }
  const getCase = dependencies.getCase || getAgentEmbeddingEvaluationCase;
  const cases = [];
  for (const caseId of input.caseIds) {
    const evaluationCase = await getCase(caseId);
    if (evaluationCase.sourceRunId !== runId || evaluationCase.profileId !== input.profileId || Number(evaluationCase.profileVersion) !== input.profileVersion) {
      const error = new Error("Embedding Evaluation Case does not match the Run/Profile Evaluation Set");
      error.code = "EMBEDDING_EVALUATION_CASE_SCOPE_MISMATCH";
      throw error;
    }
    if (evaluationCase.status !== "active") {
      const error = new Error("Retired Embedding Evaluation Case cannot enter an Evaluation Set");
      error.code = "EMBEDDING_EVALUATION_CASE_RETIRED";
      throw error;
    }
    if (evaluationCase.agentId !== input.agentId || evaluationCase.roleId !== input.roleId) {
      const error = new Error("Embedding Evaluation Cases must share the Set Agent/Role binding");
      error.code = "EMBEDDING_EVALUATION_CASE_SCOPE_MISMATCH";
      throw error;
    }
    cases.push(evaluationCase);
  }
  const heldOutCount = cases.filter((evaluationCase) => evaluationCase.split === "held-out").length;
  const calibrationCount = cases.length - heldOutCount;
  const runCase = dependencies.runCase || executeAgentRunEmbeddingEvaluationCase;
  const evaluations = [];
  for (const evaluationCase of cases) {
    evaluations.push(await runCase(runId, evaluationCase.id, {
      maxResults: Math.min(10, evaluationCase.candidateIds.length),
      minScore: -1,
      reason: input.reason,
      idempotencyKey: `${input.idempotencyKey}:case:${evaluationCase.id}`
    }, dependencies));
  }
  const average = (key) => evaluations.reduce((sum, evaluation) => sum + Number(evaluation.metrics?.[key] || 0), 0) / evaluations.length;
  const metrics = {
    caseCount: cases.length,
    heldOutCaseCount: heldOutCount,
    calibrationCaseCount: calibrationCount,
    meanDenseRecallAtK: average("meanRecallAtK"),
    meanDenseMeanReciprocalRank: average("meanReciprocalRank"),
    meanLexicalRecallAtK: average("lexicalMeanRecallAtK"),
    meanDenseRecallDelta: average("denseRecallDelta"),
    unauthorizedOrStaleLeakCount: evaluations.reduce((sum, evaluation) => sum + Number(evaluation.metrics?.unauthorizedOrStaleLeakCount || 0), 0)
  };
  const thresholdPolicy = {
    policyVersion: "embedding-quality-gates-v1",
    minHeldOutCases: input.minHeldOutCases,
    minDenseRecallAtK: input.minDenseRecallAtK,
    minDenseMeanReciprocalRank: input.minDenseMeanReciprocalRank,
    minDenseRecallDelta: input.minDenseRecallDelta
  };
  const gates = {
    heldOutCases: heldOutCount >= input.minHeldOutCases,
    noUnauthorizedOrStaleLeaks: metrics.unauthorizedOrStaleLeakCount === 0,
    denseRecallAtK: metrics.meanDenseRecallAtK >= input.minDenseRecallAtK,
    denseMeanReciprocalRank: metrics.meanDenseMeanReciprocalRank >= input.minDenseMeanReciprocalRank,
    denseRecallDelta: metrics.meanDenseRecallDelta >= input.minDenseRecallDelta
  };
  const status = Object.values(gates).every(Boolean) ? "passed" : gates.noUnauthorizedOrStaleLeaks ? "limited" : "failed";
  const createSet = dependencies.createSet || createAgentEmbeddingEvaluationSet;
  return createSet({
    projectId: detail.run.projectId,
    sourceRunId: runId,
    profileId: input.profileId,
    profileVersion: input.profileVersion,
    caseIds: cases.map((evaluationCase) => evaluationCase.id),
    evaluationIds: evaluations.map((evaluation) => evaluation.id),
    thresholdPolicy,
    metrics,
    gates,
    status,
    reason: input.reason,
    createdBy: input.agentId,
    idempotencyKey: input.idempotencyKey
  });
}
