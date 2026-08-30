import crypto from "node:crypto";

export const VECTOR_INDEX_PROFILE_VERSION = "vector-index-profile-v1";
export const VECTOR_INDEX_PARITY_EVALUATOR_VERSION = "vector-index-parity-evaluator-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;

export function defineVectorIndexProfile({ backend, dimensions, distanceMetric = "cosine", normalization = "l2", exact = true, operatorClass = null }) {
  if (!new Set(["postgresql-array", "pgvector"]).has(backend) || !Number.isInteger(dimensions) || dimensions < 2 || dimensions > 4096 || distanceMetric !== "cosine" || normalization !== "l2") throw new Error("Vector Index Profile is invalid");
  if (backend === "postgresql-array" && (exact !== true || operatorClass != null)) throw new Error("PostgreSQL array Profile must remain exact without an operator class");
  if (backend === "pgvector" && !new Set([null, "vector_cosine_ops"]).has(operatorClass)) throw new Error("pgvector cosine operator class is invalid");
  const descriptor = { profileVersion: VECTOR_INDEX_PROFILE_VERSION, backend, dimensions, distanceMetric, normalization, exact: exact === true, operatorClass };
  return { ...descriptor, profileHash: hash(descriptor) };
}

export function evaluateVectorIndexParity({ baselineProfile, indexedProfile, baselineCandidates, indexedCandidates, scoreTolerance = 1e-9, unauthorizedLeakCount = 0, invalidatedLeakCount = 0 }) {
  if (baselineProfile?.profileVersion !== VECTOR_INDEX_PROFILE_VERSION || indexedProfile?.profileVersion !== VECTOR_INDEX_PROFILE_VERSION || baselineProfile.dimensions !== indexedProfile.dimensions || baselineProfile.distanceMetric !== indexedProfile.distanceMetric || baselineProfile.normalization !== indexedProfile.normalization) throw new Error("Vector Index parity Profiles are incompatible");
  if (!Array.isArray(baselineCandidates) || !Array.isArray(indexedCandidates) || baselineCandidates.length > 1000 || indexedCandidates.length > 1000 || !Number.isFinite(scoreTolerance) || scoreTolerance < 0 || scoreTolerance > 0.01) throw new Error("Vector Index parity input is invalid");
  const normalize = (candidates) => candidates.map((candidate, index) => ({ memoryId: candidate.memoryId, embeddingId: candidate.embeddingId || null, rank: Number(candidate.rank || index + 1), score: Number(candidate.score), sourceRefs: [...new Set(candidate.sourceRefs || [])].sort() }));
  const baseline = normalize(baselineCandidates);
  const indexed = normalize(indexedCandidates);
  const exactIdsAndRanks = baseline.length === indexed.length && baseline.every((candidate, index) => candidate.memoryId === indexed[index]?.memoryId && candidate.embeddingId === indexed[index]?.embeddingId && candidate.rank === indexed[index]?.rank);
  const scoresWithinTolerance = exactIdsAndRanks && baseline.every((candidate, index) => Number.isFinite(candidate.score) && Number.isFinite(indexed[index].score) && Math.abs(candidate.score - indexed[index].score) <= scoreTolerance);
  const sourceRefsPreserved = exactIdsAndRanks && baseline.every((candidate, index) => hash(candidate.sourceRefs) === hash(indexed[index].sourceRefs));
  const gates = { exactIdsAndRanks, scoresWithinTolerance, sourceRefsPreserved, noUnauthorizedLeaks: Number(unauthorizedLeakCount) === 0, noInvalidatedLeaks: Number(invalidatedLeakCount) === 0 };
  const metrics = { candidateCount: baseline.length, maxScoreDelta: exactIdsAndRanks && baseline.length ? Math.max(...baseline.map((candidate, index) => Math.abs(candidate.score - indexed[index].score))) : null, unauthorizedLeakCount: Number(unauthorizedLeakCount), invalidatedLeakCount: Number(invalidatedLeakCount) };
  const result = { evaluatorVersion: VECTOR_INDEX_PARITY_EVALUATOR_VERSION, status: Object.values(gates).every(Boolean) ? "passed" : "failed", baselineProfileHash: baselineProfile.profileHash, indexedProfileHash: indexedProfile.profileHash, baseline, indexed, scoreTolerance, metrics, gates };
  return { ...result, parityHash: hash(result) };
}
