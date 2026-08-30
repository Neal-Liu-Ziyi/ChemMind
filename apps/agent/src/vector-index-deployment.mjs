import crypto from "node:crypto";

export const VECTOR_INDEX_BUILD_VERSION = "vector-index-build-v1";
export const VECTOR_INDEX_DEPLOYMENT_VERSION = "vector-index-deployment-v1";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;

function normalizedRecord(record) {
  if (!record?.embeddingId || !record?.memoryId || !record?.memoryInputHash || !record?.sourceRefsHash || !record?.vectorHash || !Number.isInteger(Number(record.dimensions))) throw new Error("Vector Index source record is invalid");
  return {
    embeddingId: record.embeddingId,
    memoryId: record.memoryId,
    memoryInputHash: record.memoryInputHash,
    sourceRefsHash: record.sourceRefsHash,
    vectorHash: record.vectorHash,
    dimensions: Number(record.dimensions),
    importance: Number(record.importance || 0),
    invalidated: record.invalidated === true
  };
}

export function buildVectorIndexSourceSnapshot({ embeddingProfileId, embeddingProfileVersion, dimensions, records }) {
  if (!embeddingProfileId || !Number.isInteger(Number(embeddingProfileVersion)) || !Number.isInteger(Number(dimensions)) || dimensions < 2 || dimensions > 4096 || !Array.isArray(records) || records.length > 10000) throw new Error("Vector Index source snapshot input is invalid");
  const normalized = records.map(normalizedRecord).sort((left, right) => left.embeddingId.localeCompare(right.embeddingId));
  if (new Set(normalized.map((record) => record.embeddingId)).size !== normalized.length || normalized.some((record) => record.dimensions !== Number(dimensions) || !Number.isFinite(record.importance) || record.importance < 0 || record.importance > 1)) throw new Error("Vector Index source snapshot contains duplicate or incompatible records");
  const active = normalized.filter((record) => !record.invalidated);
  const descriptor = {
    buildVersion: VECTOR_INDEX_BUILD_VERSION,
    embeddingProfileId,
    embeddingProfileVersion: Number(embeddingProfileVersion),
    dimensions: Number(dimensions),
    recordCount: normalized.length,
    activeCount: active.length,
    invalidatedCount: normalized.length - active.length,
    records: normalized
  };
  return { ...descriptor, activeEmbeddingIds: active.map((record) => record.embeddingId), sourceSnapshotHash: hash(descriptor) };
}

export function verifyVectorIndexBuild({ sourceSnapshot, derivativeSnapshot }) {
  if (!sourceSnapshot?.sourceSnapshotHash || !derivativeSnapshot?.snapshotHash || !Array.isArray(derivativeSnapshot.records)) throw new Error("Vector Index Build verification input is invalid");
  const expected = sourceSnapshot.records.filter((record) => !record.invalidated).map((record) => ({ embeddingId: record.embeddingId, memoryId: record.memoryId, memoryInputHash: record.memoryInputHash, sourceRefsHash: record.sourceRefsHash, vectorHash: record.vectorHash })).sort((left, right) => left.embeddingId.localeCompare(right.embeddingId));
  const observed = derivativeSnapshot.records.map((record) => ({ embeddingId: record.embeddingId, memoryId: record.memoryId, memoryInputHash: record.memoryInputHash, sourceRefsHash: record.sourceRefsHash, vectorHash: record.vectorHash })).sort((left, right) => left.embeddingId.localeCompare(right.embeddingId));
  const gates = {
    exactRecordCount: expected.length === observed.length,
    exactEmbeddingIds: hash(expected.map((record) => record.embeddingId)) === hash(observed.map((record) => record.embeddingId)),
    exactBindings: hash(expected) === hash(observed),
    invalidatedExcluded: sourceSnapshot.records.filter((record) => record.invalidated).every((record) => !observed.some((item) => item.embeddingId === record.embeddingId))
  };
  const report = { buildVersion: VECTOR_INDEX_BUILD_VERSION, status: Object.values(gates).every(Boolean) ? "passed" : "failed", sourceSnapshotHash: sourceSnapshot.sourceSnapshotHash, derivativeSnapshotHash: derivativeSnapshot.snapshotHash, expectedCount: expected.length, observedCount: observed.length, gates };
  return { ...report, verificationHash: hash(report) };
}

export function aggregateVectorIndexParity({ profileHash, buildHash, queryResults }) {
  if (!profileHash || !buildHash || !Array.isArray(queryResults) || !queryResults.length || queryResults.length > 20 || queryResults.some((result) => !result?.parityHash)) throw new Error("Vector Index parity aggregation input is invalid");
  const gates = {
    allQueriesPassed: queryResults.every((result) => result.status === "passed"),
    noUnauthorizedLeaks: queryResults.every((result) => result.gates?.noUnauthorizedLeaks === true),
    noInvalidatedLeaks: queryResults.every((result) => result.gates?.noInvalidatedLeaks === true),
    exactIdsAndRanks: queryResults.every((result) => result.gates?.exactIdsAndRanks === true),
    sourceRefsPreserved: queryResults.every((result) => result.gates?.sourceRefsPreserved === true),
    scoresWithinTolerance: queryResults.every((result) => result.gates?.scoresWithinTolerance === true)
  };
  const metrics = {
    queryCount: queryResults.length,
    maxScoreDelta: Math.max(...queryResults.map((result) => Number(result.metrics?.maxScoreDelta || 0))),
    unauthorizedLeakCount: queryResults.reduce((sum, result) => sum + Number(result.metrics?.unauthorizedLeakCount || 0), 0),
    invalidatedLeakCount: queryResults.reduce((sum, result) => sum + Number(result.metrics?.invalidatedLeakCount || 0), 0)
  };
  const report = { deploymentVersion: VECTOR_INDEX_DEPLOYMENT_VERSION, status: Object.values(gates).every(Boolean) ? "passed" : "failed", profileHash, buildHash, queryParityHashes: queryResults.map((result) => result.parityHash), metrics, gates };
  return { ...report, parityHash: hash(report) };
}

export function decideVectorIndexDeployment({ action, profileHash, buildHash, parityHash, reason, researcherConfirmed }) {
  if (!new Set(["activate", "deactivate", "reject"]).has(action) || !profileHash || !buildHash || !parityHash || !String(reason || "").trim() || researcherConfirmed !== true) throw new Error("Vector Index deployment decision is invalid");
  const decision = { deploymentVersion: VECTOR_INDEX_DEPLOYMENT_VERSION, action, profileHash, buildHash, parityHash, reason: String(reason).trim(), researcherConfirmed: true };
  return { ...decision, decisionHash: hash(decision) };
}
