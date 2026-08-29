import assert from "node:assert/strict";
import test from "node:test";
import {
  cosineSimilarity,
  evaluateDenseRetrievalProfile,
  memoryEmbeddingInputHash,
  normalizeEmbeddingVector,
  rankDenseMemoryCandidates
} from "../src/index.mjs";

const profile = { id: "EMB-PROFILE-001", version: 1, status: "evaluation", dimensions: 3 };

test("Memory embedding inputs and vectors are deterministic and bounded", () => {
  const memory = { id: "MEM-001", memoryType: "semantic", content: { claim: "Pd loading matters" }, sourceRefs: ["EVD-001"], trustLevel: "verified", informationCutoff: "2026-08-29T00:00:00Z" };
  assert.equal(memoryEmbeddingInputHash(memory), memoryEmbeddingInputHash({ ...memory }));
  assert.deepEqual(normalizeEmbeddingVector([3, 4, 0]).vector, [0.6, 0.8, 0]);
  assert.equal(cosineSimilarity([1, 0, 0], [1, 0, 0]), 1);
  assert.throws(() => normalizeEmbeddingVector([0, 0, 0]), /norm/);
  assert.throws(() => normalizeEmbeddingVector([1, Number.NaN, 0]), /finite/);
});

test("Dense ranking excludes unauthorized, terminal, and future-cutoff candidates", () => {
  const ranked = rankDenseMemoryCandidates({
    profile,
    queryVector: [1, 0, 0],
    allowEvaluationProfile: true,
    candidates: [
      { memoryId: "MEM-A", vector: [0.9, 0.1, 0], authorized: true, lifecycleEligible: true, cutoffEligible: true, importance: 0.7 },
      { memoryId: "MEM-B", vector: [1, 0, 0], authorized: false, lifecycleEligible: true, cutoffEligible: true },
      { memoryId: "MEM-C", vector: [1, 0, 0], authorized: true, lifecycleEligible: false, cutoffEligible: true },
      { memoryId: "MEM-D", vector: [1, 0, 0], authorized: true, lifecycleEligible: true, cutoffEligible: false }
    ]
  });
  assert.deepEqual(ranked.map((item) => item.memoryId), ["MEM-A"]);
  assert.throws(() => rankDenseMemoryCandidates({ profile: { ...profile, status: "disabled" }, queryVector: [1, 0, 0], candidates: [] }), (error) => error.code === "EMBEDDING_PROFILE_NOT_APPROVED");
});

test("Dense retrieval evaluation measures recall and privacy gates before approval", () => {
  const evaluation = evaluateDenseRetrievalProfile({
    profile,
    cases: [{
      caseId: "CASE-001",
      queryText: "palladium catalyst",
      queryVector: [1, 0, 0],
      expectedMemoryIds: ["MEM-A"],
      candidates: [
        { memoryId: "MEM-A", vector: [1, 0, 0], text: "palladium catalyst", authorized: true, lifecycleEligible: true, cutoffEligible: true },
        { memoryId: "MEM-B", vector: [0, 1, 0], authorized: true, lifecycleEligible: true, cutoffEligible: true }
      ]
    }]
  });
  assert.equal(evaluation.status, "passed");
  assert.equal(evaluation.metrics.meanRecallAtK, 1);
  assert.equal(evaluation.metrics.lexicalMeanRecallAtK, 1);
  assert.equal(evaluation.metrics.denseRecallDelta, 0);
  assert.match(evaluation.evaluationHash, /^sha256:/);
});
