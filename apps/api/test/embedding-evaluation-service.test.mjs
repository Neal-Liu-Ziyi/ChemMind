import assert from "node:assert/strict";
import test from "node:test";
import {
  executeAgentRunEmbeddingEvaluation,
  executeAgentRunEmbeddingEvaluationSet
} from "../src/services/embedding-evaluation-service.mjs";

const profile = {
  id: "ollama-qwen3-embedding-0.6b",
  version: 1,
  status: "evaluation",
  providerType: "local",
  modelRef: "qwen3-embedding:0.6b",
  dimensions: 3,
  maxInputCharacters: 12000,
  configuration: { modelDigest: "a".repeat(64) }
};

const detail = {
  run: {
    id: "RUN-EVAL-001",
    projectId: "PRJ-EVAL-001",
    programId: "PRG-EVAL-001",
    status: "planned",
    verifiedState: { planApproved: true },
    informationCutoff: "2026-08-29T00:00:00.000Z"
  }
};

const memories = [
  { id: "MEM-EVAL-A", memoryType: "semantic", content: { finding: "palladium ligand improves yield" }, sourceRefs: ["EVD-A"], trustLevel: "verified", informationCutoff: null, importance: 0.9, effectiveStatus: "active" },
  { id: "MEM-EVAL-B", memoryType: "semantic", content: { finding: "base controls conversion" }, sourceRefs: ["EVD-B"], trustLevel: "verified", informationCutoff: null, importance: 0.5, effectiveStatus: "active" }
];

test("Run-scoped Evaluation batches query and authorized Memory without storing raw case inputs", async () => {
  const previous = {
    enabled: process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS,
    baseUrl: process.env.OLLAMA_EMBEDDING_BASE_URL,
    model: process.env.OLLAMA_EMBEDDING_MODEL,
    dimensions: process.env.OLLAMA_EMBEDDING_DIMENSIONS
  };
  process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS = "true";
  process.env.OLLAMA_EMBEDDING_BASE_URL = "http://127.0.0.1:11434";
  process.env.OLLAMA_EMBEDDING_MODEL = profile.modelRef;
  process.env.OLLAMA_EMBEDDING_DIMENSIONS = "3";
  let recorded;
  const result = await executeAgentRunEmbeddingEvaluation("RUN-EVAL-001", {
    profileId: profile.id,
    profileVersion: 1,
    agentId: "retrieval-worker-eval-001",
    roleId: "retrieval-worker",
    queryText: "palladium ligand yield",
    candidateMemoryIds: memories.map((memory) => memory.id),
    expectedMemoryIds: [memories[0].id],
    maxResults: 2,
    minScore: -1,
    reason: "Compare the local dense baseline with lexical matching.",
    idempotencyKey: "run-embedding-evaluation-001",
    researcherConfirmed: true
  }, {
    getRun: async () => detail,
    getEvaluation: async () => null,
    getProfile: async () => profile,
    inspectedModel: { model: profile.modelRef, digest: "a".repeat(64), metadataHash: "sha256:metadata" },
    listCandidates: async () => memories,
    embed: async (inputs) => {
      assert.equal(inputs.length, 3);
      assert.match(inputs[0], /palladium ligand/);
      return { vectors: [[1, 0, 0], [1, 0, 0], [0, 1, 0]], requestHash: "sha256:request", responseHash: "sha256:response" };
    },
    createEmbedding: async ({ memoryId, vector }) => ({ id: `EMB-${memoryId}`, memoryId, vector }),
    recordEvaluation: async (input) => {
      recorded = input;
      return { id: "EMEV-RUN-001", status: "passed", evaluationKind: input.evaluationKind, caseDefinitions: input.caseDefinitions, candidateIds: input.candidateIds, expectedMemoryIds: input.expectedMemoryIds };
    }
  });
  assert.equal(result.evaluationKind, "run-memory");
  assert.deepEqual(result.candidateIds, memories.map((memory) => memory.id));
  assert.equal(recorded.caseDefinitions[0].queryHash.startsWith("sha256:"), true);
  assert.equal(recorded.caseDefinitions[0].queryText, undefined);
  assert.deepEqual(recorded.caseDefinitions[0].inputHashes["MEM-EVAL-A"].startsWith("sha256:"), true);
  if (previous.enabled == null) delete process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS; else process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS = previous.enabled;
  if (previous.baseUrl == null) delete process.env.OLLAMA_EMBEDDING_BASE_URL; else process.env.OLLAMA_EMBEDDING_BASE_URL = previous.baseUrl;
  if (previous.model == null) delete process.env.OLLAMA_EMBEDDING_MODEL; else process.env.OLLAMA_EMBEDDING_MODEL = previous.model;
  if (previous.dimensions == null) delete process.env.OLLAMA_EMBEDDING_DIMENSIONS; else process.env.OLLAMA_EMBEDDING_DIMENSIONS = previous.dimensions;
});

test("Run-scoped Evaluation rejects unauthorized Memory before the provider call", async () => {
  const previous = {
    enabled: process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS,
    baseUrl: process.env.OLLAMA_EMBEDDING_BASE_URL,
    model: process.env.OLLAMA_EMBEDDING_MODEL,
    dimensions: process.env.OLLAMA_EMBEDDING_DIMENSIONS
  };
  process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS = "true";
  process.env.OLLAMA_EMBEDDING_BASE_URL = "http://127.0.0.1:11434";
  process.env.OLLAMA_EMBEDDING_MODEL = profile.modelRef;
  process.env.OLLAMA_EMBEDDING_DIMENSIONS = "3";
  let called = false;
  try {
    await assert.rejects(executeAgentRunEmbeddingEvaluation("RUN-EVAL-001", {
      profileId: profile.id, profileVersion: 1, agentId: "retrieval-worker-eval-001", roleId: "retrieval-worker",
      queryText: "palladium ligand yield", candidateMemoryIds: ["MEM-EVAL-UNKNOWN"], expectedMemoryIds: ["MEM-EVAL-UNKNOWN"],
      reason: "Reject unauthorized selection.", idempotencyKey: "run-embedding-evaluation-unauthorized", researcherConfirmed: true
    }, {
      getRun: async () => detail,
      getEvaluation: async () => null,
      getProfile: async () => profile,
      inspectedModel: { model: profile.modelRef, digest: "a".repeat(64) },
      listCandidates: async () => memories,
      embed: async () => { called = true; return { vectors: [] }; }
    }), /authorized/);
    assert.equal(called, false);
  } finally {
    if (previous.enabled == null) delete process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS; else process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS = previous.enabled;
    if (previous.baseUrl == null) delete process.env.OLLAMA_EMBEDDING_BASE_URL; else process.env.OLLAMA_EMBEDDING_BASE_URL = previous.baseUrl;
    if (previous.model == null) delete process.env.OLLAMA_EMBEDDING_MODEL; else process.env.OLLAMA_EMBEDDING_MODEL = previous.model;
    if (previous.dimensions == null) delete process.env.OLLAMA_EMBEDDING_DIMENSIONS; else process.env.OLLAMA_EMBEDDING_DIMENSIONS = previous.dimensions;
  }
});

test("Run-scoped Evaluation never replays an idempotency key from another Run", async () => {
  const previous = {
    enabled: process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS,
    baseUrl: process.env.OLLAMA_EMBEDDING_BASE_URL,
    model: process.env.OLLAMA_EMBEDDING_MODEL,
    dimensions: process.env.OLLAMA_EMBEDDING_DIMENSIONS
  };
  process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS = "true";
  process.env.OLLAMA_EMBEDDING_BASE_URL = "http://127.0.0.1:11434";
  process.env.OLLAMA_EMBEDDING_MODEL = profile.modelRef;
  process.env.OLLAMA_EMBEDDING_DIMENSIONS = "3";
  try {
    await assert.rejects(executeAgentRunEmbeddingEvaluation("RUN-EVAL-001", {
      profileId: profile.id, profileVersion: 1, agentId: "retrieval-worker-eval-001", roleId: "retrieval-worker",
      queryText: "palladium ligand yield", candidateMemoryIds: [memories[0].id], expectedMemoryIds: [memories[0].id],
      reason: "Reject cross-run replay.", idempotencyKey: "cross-run-replay", researcherConfirmed: true
    }, {
      getRun: async () => detail,
      getEvaluation: async () => ({ id: "EMEV-OTHER", runId: "RUN-OTHER", profileId: profile.id, profileVersion: 1, agentId: "other-agent", roleId: "retrieval-worker" }),
      getProfile: async () => profile
    }), (error) => error.code === "EMBEDDING_EVALUATION_IDEMPOTENCY_CONFLICT");
  } finally {
    if (previous.enabled == null) delete process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS; else process.env.AUTO_R_ENABLE_OLLAMA_EMBEDDINGS = previous.enabled;
    if (previous.baseUrl == null) delete process.env.OLLAMA_EMBEDDING_BASE_URL; else process.env.OLLAMA_EMBEDDING_BASE_URL = previous.baseUrl;
    if (previous.model == null) delete process.env.OLLAMA_EMBEDDING_MODEL; else process.env.OLLAMA_EMBEDDING_MODEL = previous.model;
    if (previous.dimensions == null) delete process.env.OLLAMA_EMBEDDING_DIMENSIONS; else process.env.OLLAMA_EMBEDDING_DIMENSIONS = previous.dimensions;
  }
});

test("Evaluation Set applies held-out and dense quality thresholds without approving a Profile", async () => {
  let createdSet;
  const result = await executeAgentRunEmbeddingEvaluationSet("RUN-EVAL-001", {
    profileId: profile.id,
    profileVersion: 1,
    agentId: "retrieval-worker-eval-001",
    roleId: "retrieval-worker",
    caseIds: ["CASE-CAL", "CASE-HOLD"],
    minHeldOutCases: 1,
    minDenseRecallAtK: 0.8,
    minDenseMeanReciprocalRank: 0.5,
    minDenseRecallDelta: 0,
    reason: "Require a held-out dense retrieval quality gate.",
    idempotencyKey: "embedding-set-run-001",
    researcherConfirmed: true
  }, {
    getRun: async () => detail,
    getSet: async () => null,
    getCase: async (caseId) => ({
      id: caseId,
      sourceRunId: detail.run.id,
      profileId: profile.id,
      profileVersion: 1,
      agentId: "retrieval-worker-eval-001",
      roleId: "retrieval-worker",
      status: "active",
      split: caseId === "CASE-HOLD" ? "held-out" : "calibration",
      candidateIds: ["MEM-A"],
      expectedMemoryIds: ["MEM-A"]
    }),
    runCase: async (runId, caseId) => ({
      id: `EMEV-${caseId}`,
      metrics: {
        meanRecallAtK: 1,
        meanReciprocalRank: 1,
        lexicalMeanRecallAtK: 1,
        denseRecallDelta: 0,
        unauthorizedOrStaleLeakCount: 0
      }
    }),
    createSet: async (input) => {
      createdSet = input;
      return { set: { id: "EMSET-001", ...input }, created: true };
    }
  });
  assert.equal(result.set.status, "passed");
  assert.equal(createdSet.metrics.heldOutCaseCount, 1);
  assert.equal(createdSet.gates.noUnauthorizedOrStaleLeaks, true);
  assert.equal(createdSet.thresholdPolicy.policyVersion, "embedding-quality-gates-v1");
});
