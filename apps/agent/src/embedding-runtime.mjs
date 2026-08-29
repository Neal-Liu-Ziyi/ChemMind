import crypto from "node:crypto";

export const EMBEDDING_INPUT_SCHEMA_VERSION = "memory-embedding-input-v1";
export const DENSE_RETRIEVAL_EVALUATOR_VERSION = "dense-retrieval-evaluator-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  }
  return value;
}

function hash(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

export function canonicalMemoryEmbeddingInput(memory) {
  if (!memory?.id || !memory?.content || typeof memory.content !== "object" || Array.isArray(memory.content)) {
    throw new Error("Memory embedding input is invalid");
  }
  return {
    schemaVersion: EMBEDDING_INPUT_SCHEMA_VERSION,
    memoryId: memory.id,
    memoryType: memory.memoryType,
    content: memory.content,
    sourceRefs: memory.sourceRefs || [],
    trustLevel: memory.trustLevel,
    informationCutoff: memory.informationCutoff || null
  };
}

export function memoryEmbeddingInputHash(memory) {
  return hash(canonicalMemoryEmbeddingInput(memory));
}

export function normalizeEmbeddingVector(vector, expectedDimensions = null) {
  if (!Array.isArray(vector) || vector.length < 2 || vector.length > 4096) {
    throw new Error("Embedding vector dimensions must be between 2 and 4096");
  }
  if (expectedDimensions != null && vector.length !== expectedDimensions) {
    throw new Error("Embedding vector dimensions do not match the Profile");
  }
  const values = vector.map(Number);
  if (values.some((value) => !Number.isFinite(value))) throw new Error("Embedding vector must contain only finite numbers");
  const norm = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0));
  if (!Number.isFinite(norm) || norm === 0) throw new Error("Embedding vector norm must be greater than zero");
  const normalized = values.map((value) => value / norm);
  return { vector: normalized, dimensions: normalized.length, norm: 1, inputNorm: norm, vectorHash: hash(normalized) };
}

export function cosineSimilarity(left, right) {
  const normalizedLeft = normalizeEmbeddingVector(left);
  const normalizedRight = normalizeEmbeddingVector(right, normalizedLeft.dimensions);
  return normalizedLeft.vector.reduce((sum, value, index) => sum + value * normalizedRight.vector[index], 0);
}

function assertProfileEligible(profile, allowEvaluationProfile) {
  if (!profile || !profile.id || !profile.version) throw new Error("Embedding Profile is required");
  if (profile.status !== "approved" && !(allowEvaluationProfile && profile.status === "evaluation")) {
    const error = new Error("Dense retrieval requires an approved Embedding Profile");
    error.code = "EMBEDDING_PROFILE_NOT_APPROVED";
    throw error;
  }
}

export function rankDenseMemoryCandidates({ profile, queryVector, candidates, maxResults = 10, minScore = -1, allowEvaluationProfile = false }) {
  assertProfileEligible(profile, allowEvaluationProfile);
  if (!Number.isInteger(maxResults) || maxResults < 1 || maxResults > 100) throw new Error("Dense retrieval maxResults is invalid");
  if (!Number.isFinite(minScore) || minScore < -1 || minScore > 1) throw new Error("Dense retrieval minScore is invalid");
  const query = normalizeEmbeddingVector(queryVector, profile.dimensions);
  return candidates
    .filter((candidate) => candidate.authorized === true && candidate.lifecycleEligible === true && candidate.cutoffEligible === true)
    .map((candidate) => {
      const embedding = normalizeEmbeddingVector(candidate.vector, profile.dimensions);
      const score = query.vector.reduce((sum, value, index) => sum + value * embedding.vector[index], 0);
      return {
        memoryId: candidate.memoryId,
        embeddingId: candidate.embeddingId || null,
        score,
        importance: Number(candidate.importance || 0),
        sourceRefs: candidate.sourceRefs || []
      };
    })
    .filter((candidate) => candidate.score >= minScore)
    .sort((left, right) => right.score - left.score || right.importance - left.importance || left.memoryId.localeCompare(right.memoryId))
    .slice(0, maxResults)
    .map((candidate, index) => ({ ...candidate, rank: index + 1 }));
}

function lexicalTokens(value) {
  return [...new Set(String(value || "").normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}_-]*/gu) || [])];
}

export function rankLexicalMemoryCandidates({ query, candidates, maxResults = 10 }) {
  if (typeof query !== "string") throw new Error("Lexical retrieval query is required");
  if (!query.trim()) return [];
  if (!Number.isInteger(maxResults) || maxResults < 1 || maxResults > 100) throw new Error("Lexical retrieval maxResults is invalid");
  const queryTerms = lexicalTokens(query);
  return candidates
    .filter((candidate) => candidate.authorized === true && candidate.lifecycleEligible === true && candidate.cutoffEligible === true)
    .map((candidate) => {
      const candidateTerms = new Set(lexicalTokens(candidate.text));
      const matchedTerms = queryTerms.filter((term) => candidateTerms.has(term));
      return {
        memoryId: candidate.memoryId,
        score: queryTerms.length ? matchedTerms.length / queryTerms.length : 0,
        matchedTerms,
        importance: Number(candidate.importance || 0),
        sourceRefs: candidate.sourceRefs || []
      };
    })
    .filter((candidate) => candidate.score > 0)
    .sort((left, right) => right.score - left.score || right.importance - left.importance || left.memoryId.localeCompare(right.memoryId))
    .slice(0, maxResults)
    .map((candidate, index) => ({ ...candidate, rank: index + 1 }));
}

export function evaluateDenseRetrievalProfile({ profile, cases }) {
  if (!Array.isArray(cases) || !cases.length || cases.length > 100) throw new Error("Dense retrieval evaluation cases are required");
  const caseResults = cases.map((evaluationCase) => {
    const ranked = rankDenseMemoryCandidates({
      profile,
      queryVector: evaluationCase.queryVector,
      candidates: evaluationCase.candidates,
      maxResults: evaluationCase.maxResults || 10,
      minScore: evaluationCase.minScore ?? -1,
      allowEvaluationProfile: true
    });
    const lexicalRanked = rankLexicalMemoryCandidates({
      query: evaluationCase.queryText || evaluationCase.query || "",
      candidates: evaluationCase.candidates,
      maxResults: evaluationCase.maxResults || 10
    });
    const expected = [...new Set(evaluationCase.expectedMemoryIds || [])];
    const rankedIds = ranked.map((item) => item.memoryId);
    const matched = expected.filter((memoryId) => rankedIds.includes(memoryId));
    const firstExpectedRank = ranked.find((item) => expected.includes(item.memoryId))?.rank || null;
    const lexicalIds = lexicalRanked.map((item) => item.memoryId);
    const lexicalMatched = expected.filter((memoryId) => lexicalIds.includes(memoryId));
    const lexicalFirstExpectedRank = lexicalRanked.find((item) => expected.includes(item.memoryId))?.rank || null;
    const leakedCandidates = (evaluationCase.candidates || []).filter((candidate) =>
      rankedIds.includes(candidate.memoryId)
      && !(candidate.authorized === true && candidate.lifecycleEligible === true && candidate.cutoffEligible === true));
    return {
      caseId: evaluationCase.caseId,
      expectedMemoryIds: expected,
      rankedMemoryIds: rankedIds,
      lexicalRankedMemoryIds: lexicalIds,
      recallAtK: expected.length ? matched.length / expected.length : 1,
      reciprocalRank: firstExpectedRank ? 1 / firstExpectedRank : 0,
      lexicalRecallAtK: expected.length ? lexicalMatched.length / expected.length : 1,
      lexicalReciprocalRank: lexicalFirstExpectedRank ? 1 / lexicalFirstExpectedRank : 0,
      unauthorizedOrStaleLeakCount: leakedCandidates.length,
      denseRank: firstExpectedRank,
      lexicalRank: lexicalFirstExpectedRank
    };
  });
  const metrics = {
    caseCount: caseResults.length,
    meanRecallAtK: caseResults.reduce((sum, item) => sum + item.recallAtK, 0) / caseResults.length,
    meanReciprocalRank: caseResults.reduce((sum, item) => sum + item.reciprocalRank, 0) / caseResults.length,
    lexicalMeanRecallAtK: caseResults.reduce((sum, item) => sum + item.lexicalRecallAtK, 0) / caseResults.length,
    lexicalMeanReciprocalRank: caseResults.reduce((sum, item) => sum + item.lexicalReciprocalRank, 0) / caseResults.length,
    denseRecallDelta: (caseResults.reduce((sum, item) => sum + item.recallAtK, 0) / caseResults.length)
      - (caseResults.reduce((sum, item) => sum + item.lexicalRecallAtK, 0) / caseResults.length),
    unauthorizedOrStaleLeakCount: caseResults.reduce((sum, item) => sum + item.unauthorizedOrStaleLeakCount, 0)
  };
  const gates = {
    noUnauthorizedOrStaleLeaks: metrics.unauthorizedOrStaleLeakCount === 0,
    completeExpectedRecall: metrics.meanRecallAtK === 1,
    expectedResultRanked: metrics.meanReciprocalRank > 0
  };
  const status = Object.values(gates).every(Boolean) ? "passed" : gates.noUnauthorizedOrStaleLeaks ? "limited" : "failed";
  const result = { evaluatorVersion: DENSE_RETRIEVAL_EVALUATOR_VERSION, status, metrics, gates, cases: caseResults };
  return { ...result, evaluationHash: hash(result) };
}
