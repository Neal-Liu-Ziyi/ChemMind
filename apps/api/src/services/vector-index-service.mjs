import crypto from "node:crypto";
import {
  aggregateVectorIndexParity,
  buildVectorIndexSourceSnapshot,
  decideVectorIndexDeployment,
  defineVectorIndexProfile,
  evaluateVectorIndexParity,
  memoryEmbeddingInputHash,
  rankDenseMemoryCandidates,
  verifyVectorIndexBuild
} from "@auto-r/agent";
import { validateVectorIndexActionInput, validateVectorIndexDeploymentDecisionInput, validateVectorIndexProfileInput } from "@auto-r/contracts/agent";
import { PgvectorIndexAdapter, PGVECTOR_INDEX_ADAPTER_VERSION, PGVECTOR_INDEX_SCHEMA_VERSION, parsePgvectorIndexSettings } from "../adapters/pgvector-index-adapter.mjs";
import { getDeploymentReadyAgentEmbeddingProfile, rankAuthorizedAgentMemoryEmbeddings } from "../repositories/agent-embedding-repository.mjs";
import { listAuthorizedAgentMemoryCandidates } from "../repositories/agent-memory-repository.mjs";
import {
  createAgentVectorIndexProfile,
  getActiveAgentVectorIndexDeployment,
  getAgentVectorIndexBuild,
  getAgentVectorIndexParityRun,
  getAgentVectorIndexProfile,
  listAgentVectorIndexLedger,
  listAgentVectorIndexSourceRecords,
  recordAgentVectorIndexBuild,
  recordAgentVectorIndexDeploymentDecision,
  recordAgentVectorIndexParityRun
} from "../repositories/agent-vector-index-repository.mjs";

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}
const stableHash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
const adapterFromSettings = (settings) => new PgvectorIndexAdapter(settings);

function publicLedger(ledger) {
  return {
    profiles: ledger.profiles,
    builds: ledger.builds,
    parities: ledger.parities.map(({ results, ...parity }) => parity),
    decisions: ledger.decisions
  };
}

export async function getAgentVectorIndexRuntime(dependencies = {}) {
  const settings = (dependencies.settings || parsePgvectorIndexSettings)();
  const ledger = await (dependencies.listLedger || listAgentVectorIndexLedger)();
  let adapterStatus = { adapterVersion: PGVECTOR_INDEX_ADAPTER_VERSION, schemaVersion: PGVECTOR_INDEX_SCHEMA_VERSION, enabled: settings.enabled, configured: settings.configured, reachable: null, endpointHash: settings.endpointHash, extensionInstalled: false, extensionVersion: null, tableReady: false, dimensions: null, profileHash: null, sourceSnapshotHash: null };
  if (settings.enabled && settings.configured) {
    const adapter = dependencies.adapter || adapterFromSettings(settings);
    try { adapterStatus = await adapter.inspect(); } finally { if (!dependencies.adapter) await adapter.close(); }
  }
  const latestByProfile = new Map();
  for (const decision of ledger.decisions) if (!latestByProfile.has(decision.profileId)) latestByProfile.set(decision.profileId, decision);
  const activeDecision = ledger.decisions.find((decision) => latestByProfile.get(decision.profileId)?.id === decision.id && decision.action === "activate") || null;
  const activeProfile = activeDecision ? ledger.profiles.find((profile) => profile.id === activeDecision.profileId) : null;
  const activeBuild = activeDecision ? ledger.builds.find((build) => build.id === activeDecision.buildId) : null;
  const ready = Boolean(settings.enabled && adapterStatus.reachable && adapterStatus.extensionInstalled && adapterStatus.tableReady && activeDecision && activeProfile && activeBuild && activeProfile.endpointHash === adapterStatus.endpointHash && activeProfile.profileHash === adapterStatus.profileHash && activeProfile.dimensions === adapterStatus.dimensions && activeBuild.sourceSnapshotHash === adapterStatus.sourceSnapshotHash);
  return { ready, reason: ready ? "ready" : !settings.enabled ? "pgvector-index-disabled" : !settings.configured ? "pgvector-index-not-configured" : adapterStatus.reachable !== true ? "pgvector-index-unreachable" : !adapterStatus.extensionInstalled ? "pgvector-extension-not-installed" : !adapterStatus.tableReady ? "pgvector-index-not-prepared" : !activeDecision ? "researcher-activation-required" : "pgvector-binding-stale", adapter: adapterStatus, activeProfileId: ready ? activeProfile.id : null, activeDecisionId: ready ? activeDecision.id : null, ...publicLedger(ledger) };
}

export async function prepareAgentVectorIndexProfile(payload, dependencies = {}) {
  const input = (dependencies.validate || validateVectorIndexProfileInput)(payload);
  const settings = (dependencies.settings || parsePgvectorIndexSettings)();
  if (!settings.enabled || !settings.configured) throw new Error("pgvector index must be explicitly enabled and configured before preparation");
  const approved = await (dependencies.getDeploymentReadyProfile || getDeploymentReadyAgentEmbeddingProfile)(input.embeddingProfileId, input.embeddingProfileVersion);
  if (approved.profile.dimensions !== input.expectedDimensions) throw new Error("Vector Index dimensions do not match the deployment-ready Embedding Profile");
  const vectorProfile = defineVectorIndexProfile({ backend: "pgvector", dimensions: approved.profile.dimensions, exact: true });
  const profileHash = stableHash({ vectorProfile, embeddingProfileId: approved.profile.id, embeddingProfileVersion: approved.profile.version, embeddingProfileContentHash: approved.profile.contentHash, evaluationSetId: approved.evaluationSet.id, endpointHash: settings.endpointHash, adapterVersion: PGVECTOR_INDEX_ADAPTER_VERSION, schemaVersion: PGVECTOR_INDEX_SCHEMA_VERSION });
  const adapter = dependencies.adapter || adapterFromSettings(settings);
  try {
    const inspected = await adapter.prepare({ dimensions: approved.profile.dimensions, profileHash });
    if (!inspected.reachable || !inspected.extensionInstalled || !inspected.tableReady || inspected.dimensions !== approved.profile.dimensions || inspected.profileHash !== profileHash) throw new Error("pgvector derivative database preparation failed verification");
    return (dependencies.createProfile || createAgentVectorIndexProfile)({ embeddingProfileId: approved.profile.id, embeddingProfileVersion: approved.profile.version, adapterVersion: PGVECTOR_INDEX_ADAPTER_VERSION, schemaVersion: PGVECTOR_INDEX_SCHEMA_VERSION, dimensions: approved.profile.dimensions, endpointHash: settings.endpointHash, extensionVersion: inspected.extensionVersion, profile: vectorProfile, profileHash, reason: input.reason, researcherConfirmed: true, idempotencyKey: input.idempotencyKey });
  } finally { if (!dependencies.adapter) await adapter.close(); }
}

export async function buildAgentVectorIndex(profileId, payload, dependencies = {}) {
  const input = (dependencies.validate || validateVectorIndexActionInput)(payload);
  const profile = await (dependencies.getProfile || getAgentVectorIndexProfile)(profileId);
  await (dependencies.getDeploymentReadyProfile || getDeploymentReadyAgentEmbeddingProfile)(profile.embeddingProfileId, profile.embeddingProfileVersion);
  const records = await (dependencies.listSource || listAgentVectorIndexSourceRecords)(profile.embeddingProfileId, profile.embeddingProfileVersion);
  const sourceSnapshot = buildVectorIndexSourceSnapshot({ embeddingProfileId: profile.embeddingProfileId, embeddingProfileVersion: profile.embeddingProfileVersion, dimensions: profile.dimensions, records });
  if (!sourceSnapshot.activeCount) throw new Error("Vector Index Build requires at least one current active Embedding");
  const settings = (dependencies.settings || parsePgvectorIndexSettings)();
  if (!settings.enabled || !settings.configured || settings.endpointHash !== profile.endpointHash) throw new Error("Vector Index Profile endpoint is disabled or stale");
  const adapter = dependencies.adapter || adapterFromSettings(settings);
  try {
    const derivativeSnapshot = await adapter.replaceSnapshot({ dimensions: profile.dimensions, profileHash: profile.profileHash, sourceSnapshotHash: sourceSnapshot.sourceSnapshotHash, records: records.filter((record) => !record.invalidated) });
    if (derivativeSnapshot.profileHash !== profile.profileHash || derivativeSnapshot.sourceSnapshotHash !== sourceSnapshot.sourceSnapshotHash) throw new Error("Vector Index derivative Profile or source binding is invalid");
    const verification = verifyVectorIndexBuild({ sourceSnapshot, derivativeSnapshot });
    return (dependencies.recordBuild || recordAgentVectorIndexBuild)({ profileId, sourceSnapshot, derivativeSnapshot, verification, reason: input.reason, researcherConfirmed: true, idempotencyKey: input.idempotencyKey });
  } finally { if (!dependencies.adapter) await adapter.close(); }
}

export async function evaluateAgentVectorIndexBuildParity(buildId, payload, dependencies = {}) {
  const input = (dependencies.validate || validateVectorIndexActionInput)(payload);
  const build = await (dependencies.getBuild || getAgentVectorIndexBuild)(buildId);
  if (build.status !== "passed") throw new Error("Vector Index Parity requires a passing Build");
  const profile = await (dependencies.getProfile || getAgentVectorIndexProfile)(build.profileId);
  const records = await (dependencies.listSource || listAgentVectorIndexSourceRecords)(profile.embeddingProfileId, profile.embeddingProfileVersion);
  const sourceSnapshot = buildVectorIndexSourceSnapshot({ embeddingProfileId: profile.embeddingProfileId, embeddingProfileVersion: profile.embeddingProfileVersion, dimensions: profile.dimensions, records });
  if (sourceSnapshot.sourceSnapshotHash !== build.sourceSnapshotHash) throw new Error("Vector Index Build is stale against the authoritative Embedding ledger");
  const active = records.filter((record) => !record.invalidated);
  if (!active.length) throw new Error("Vector Index Parity requires active Embeddings");
  const settings = (dependencies.settings || parsePgvectorIndexSettings)();
  const adapter = dependencies.adapter || adapterFromSettings(settings);
  try {
    const derivative = await adapter.readSnapshot();
    if (derivative.snapshotHash !== build.derivativeSnapshotHash || derivative.sourceSnapshotHash !== build.sourceSnapshotHash) throw new Error("Vector Index derivative snapshot changed after Build");
    const queries = [...active].sort((left, right) => left.vectorHash.localeCompare(right.vectorHash) || left.embeddingId.localeCompare(right.embeddingId)).slice(0, 10);
    const baselineProfile = defineVectorIndexProfile({ backend: "postgresql-array", dimensions: profile.dimensions });
    const indexedProfile = profile.profile;
    const queryResults = [];
    for (const queryRecord of queries) {
      const candidates = active.map((record) => ({ memoryId: record.memoryId, embeddingId: record.embeddingId, vector: record.vector, sourceRefs: record.sourceRefs, authorized: true, lifecycleEligible: true, cutoffEligible: true }));
      const baseline = rankDenseMemoryCandidates({ profile: { id: profile.embeddingProfileId, version: profile.embeddingProfileVersion, status: "approved", dimensions: profile.dimensions }, queryVector: queryRecord.vector, candidates, maxResults: Math.min(100, active.length), minScore: -1 });
      const rawIndexed = await adapter.rankExact({ queryVector: queryRecord.vector, dimensions: profile.dimensions, allowedEmbeddingIds: active.map((record) => record.embeddingId), maxResults: Math.min(100, active.length) });
      const recordByEmbedding = new Map(active.map((record) => [record.embeddingId, record]));
      const indexed = rawIndexed.map((item) => ({ ...item, importance: Number(recordByEmbedding.get(item.embeddingId)?.importance || 0), sourceRefs: recordByEmbedding.get(item.embeddingId)?.sourceRefs || [] })).sort((left, right) => right.score - left.score || right.importance - left.importance || left.memoryId.localeCompare(right.memoryId)).map((item, index) => ({ ...item, rank: index + 1 }));
      const allowed = new Set(active.map((record) => record.embeddingId));
      const invalidated = new Set(records.filter((record) => record.invalidated).map((record) => record.embeddingId));
      queryResults.push(evaluateVectorIndexParity({ baselineProfile, indexedProfile, baselineCandidates: baseline, indexedCandidates: indexed, scoreTolerance: 1e-6, unauthorizedLeakCount: rawIndexed.filter((item) => !allowed.has(item.embeddingId)).length, invalidatedLeakCount: rawIndexed.filter((item) => invalidated.has(item.embeddingId)).length }));
    }
    const parity = aggregateVectorIndexParity({ profileHash: profile.profileHash, buildHash: build.buildHash, queryResults });
    return (dependencies.recordParity || recordAgentVectorIndexParityRun)({ profileId: profile.id, buildId: build.id, queryEmbeddingIds: queries.map((record) => record.embeddingId), queryVectorHashes: queries.map((record) => record.vectorHash), results: queryResults, parity, reason: input.reason, researcherConfirmed: true, idempotencyKey: input.idempotencyKey });
  } finally { if (!dependencies.adapter) await adapter.close(); }
}

export async function decideAgentVectorIndexProfile(profileId, payload, dependencies = {}) {
  const input = (dependencies.validate || validateVectorIndexDeploymentDecisionInput)(payload);
  const [profile, build, parityRun] = await Promise.all([(dependencies.getProfile || getAgentVectorIndexProfile)(profileId), (dependencies.getBuild || getAgentVectorIndexBuild)(input.buildId), (dependencies.getParity || getAgentVectorIndexParityRun)(input.parityRunId)]);
  if (build.profileId !== profile.id || parityRun.profileId !== profile.id || parityRun.buildId !== build.id) throw new Error("Vector Index Deployment records are not bound to the same Profile and Build");
  if (profile.profileHash !== input.expectedProfileHash || build.buildHash !== input.expectedBuildHash || parityRun.parityHash !== input.expectedParityHash) throw new Error("Vector Index Deployment hashes are stale");
  const decision = decideVectorIndexDeployment({ action: input.action, profileHash: profile.profileHash, buildHash: build.buildHash, parityHash: parityRun.parityHash, reason: input.reason, researcherConfirmed: true });
  return (dependencies.recordDecision || recordAgentVectorIndexDeploymentDecision)({ profileId: profile.id, buildId: build.id, parityRunId: parityRun.id, decision, researcherConfirmed: true, idempotencyKey: input.idempotencyKey });
}

export async function rankAuthorizedAgentMemoryEmbeddingsWithVectorIndex(input, dependencies = {}) {
  const baseline = await (dependencies.rankBaseline || rankAuthorizedAgentMemoryEmbeddings)(input);
  const settings = (dependencies.settings || parsePgvectorIndexSettings)();
  const annotateBaseline = (reason) => baseline.map((candidate) => ({ ...candidate, vectorIndexBackend: "postgresql-array-exact", vectorIndexFallbackReason: reason }));
  if (!settings.enabled || !settings.configured) return annotateBaseline(!settings.enabled ? "pgvector-index-disabled" : "pgvector-index-not-configured");
  const deployment = await (dependencies.getDeployment || getActiveAgentVectorIndexDeployment)(input.profileId, input.profileVersion);
  if (!deployment || deployment.profile.endpointHash !== settings.endpointHash) return annotateBaseline("pgvector-deployment-not-active");
  const [records, memories] = await Promise.all([(dependencies.listSource || listAgentVectorIndexSourceRecords)(input.profileId, input.profileVersion), (dependencies.listMemories || listAuthorizedAgentMemoryCandidates)({ ...input.context, limit: 100 })]);
  const sourceSnapshot = buildVectorIndexSourceSnapshot({ embeddingProfileId: input.profileId, embeddingProfileVersion: input.profileVersion, dimensions: deployment.profile.dimensions, records });
  if (sourceSnapshot.sourceSnapshotHash !== deployment.build.sourceSnapshotHash) return annotateBaseline("pgvector-source-snapshot-stale");
  const memoryById = new Map(memories.map((memory) => [memory.id, memory]));
  const allowed = records.filter((record) => !record.invalidated && memoryById.has(record.memoryId) && record.memoryInputHash === memoryEmbeddingInputHash(memoryById.get(record.memoryId)));
  const adapter = dependencies.adapter || adapterFromSettings(settings);
  try {
    const derivative = await adapter.readSnapshot();
    if (derivative.snapshotHash !== deployment.build.derivativeSnapshotHash || derivative.sourceSnapshotHash !== deployment.build.sourceSnapshotHash || derivative.profileHash !== deployment.profile.profileHash) return annotateBaseline("pgvector-derivative-snapshot-stale");
    const raw = await adapter.rankExact({ queryVector: input.queryVector, dimensions: deployment.profile.dimensions, allowedEmbeddingIds: allowed.map((record) => record.embeddingId), maxResults: Math.min(100, Math.max(1, allowed.length)) });
    const recordByEmbedding = new Map(allowed.map((record) => [record.embeddingId, record]));
    const indexed = raw.map((item) => ({ ...item, importance: Number(memoryById.get(item.memoryId)?.importance || 0), sourceRefs: recordByEmbedding.get(item.embeddingId)?.sourceRefs || [] })).filter((item) => item.score >= Number(input.minScore ?? -1)).sort((left, right) => right.score - left.score || right.importance - left.importance || left.memoryId.localeCompare(right.memoryId)).slice(0, input.maxResults || 10).map((item, index) => ({ ...item, rank: index + 1 }));
    const parity = evaluateVectorIndexParity({ baselineProfile: defineVectorIndexProfile({ backend: "postgresql-array", dimensions: deployment.profile.dimensions }), indexedProfile: defineVectorIndexProfile({ backend: "pgvector", dimensions: deployment.profile.dimensions, exact: true }), baselineCandidates: baseline, indexedCandidates: indexed, scoreTolerance: 1e-6, unauthorizedLeakCount: raw.filter((item) => !recordByEmbedding.has(item.embeddingId)).length, invalidatedLeakCount: raw.filter((item) => records.some((record) => record.embeddingId === item.embeddingId && record.invalidated)).length });
    if (parity.status !== "passed") return annotateBaseline("pgvector-live-parity-failed");
    return indexed.map((candidate) => ({ ...candidate, vectorIndexBackend: "pgvector-exact", vectorIndexProfileId: deployment.profile.id, vectorIndexBuildId: deployment.build.id, vectorIndexParityId: deployment.parity.id }));
  } catch {
    return annotateBaseline("pgvector-runtime-unavailable");
  } finally { if (!dependencies.adapter) await adapter.close(); }
}
