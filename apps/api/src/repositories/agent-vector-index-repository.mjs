import crypto from "node:crypto";
import { query, withTransaction } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const stableHash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;

const mapProfile = (row) => ({ id: row.id, embeddingProfileId: row.embedding_profile_id, embeddingProfileVersion: Number(row.embedding_profile_version), adapterVersion: row.adapter_version, schemaVersion: row.schema_version, backend: row.backend, indexMode: row.index_mode, dimensions: Number(row.dimensions), distanceMetric: row.distance_metric, normalization: row.normalization, endpointHash: row.endpoint_hash, extensionVersion: row.extension_version, profile: row.profile, profileHash: row.profile_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, createdAt: iso(row.created_at) });
const mapBuild = (row) => ({ id: row.id, sequence: Number(row.sequence), profileId: row.profile_id, sourceSnapshotHash: row.source_snapshot_hash, derivativeSnapshotHash: row.derivative_snapshot_hash, sourceEmbeddingIds: row.source_embedding_ids, indexedEmbeddingIds: row.indexed_embedding_ids, invalidatedEmbeddingIds: row.invalidated_embedding_ids, sourceRecordCount: Number(row.source_record_count), indexedRecordCount: Number(row.indexed_record_count), invalidatedRecordCount: Number(row.invalidated_record_count), status: row.status, verification: row.verification, verificationHash: row.verification_hash, buildHash: row.build_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, createdAt: iso(row.created_at) });
const mapParity = (row) => ({ id: row.id, sequence: Number(row.sequence), profileId: row.profile_id, buildId: row.build_id, queryEmbeddingIds: row.query_embedding_ids, queryVectorHashes: row.query_vector_hashes, status: row.status, metrics: row.metrics, gates: row.gates, results: row.results, parityHash: row.parity_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, createdAt: iso(row.created_at) });
const mapDecision = (row) => ({ id: row.id, sequence: Number(row.sequence), profileId: row.profile_id, buildId: row.build_id, parityRunId: row.parity_run_id, action: row.action, expectedProfileHash: row.expected_profile_hash, expectedBuildHash: row.expected_build_hash, expectedParityHash: row.expected_parity_hash, decisionHash: row.decision_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, createdAt: iso(row.created_at) });

export async function listAgentVectorIndexSourceRecords(embeddingProfileId, embeddingProfileVersion) {
  const result = await query(
    `SELECT embedding.*, memory.source_refs, memory.importance,
      invalidation.id AS invalidation_event_id
     FROM agent_memory_embeddings embedding
     JOIN agent_memory_items memory ON memory.id = embedding.memory_id
     LEFT JOIN LATERAL (
       SELECT id FROM agent_memory_embedding_events event
       WHERE event.embedding_id = embedding.id AND event.event_type = 'invalidated'
       ORDER BY event.sequence DESC LIMIT 1
     ) invalidation ON TRUE
     WHERE embedding.profile_id = $1 AND embedding.profile_version = $2
     ORDER BY embedding.id`,
    [embeddingProfileId, Number(embeddingProfileVersion)]
  );
  return result.rows.map((row) => ({ embeddingId: row.id, memoryId: row.memory_id, memoryInputHash: row.memory_input_hash, sourceRefsHash: row.source_refs_hash, sourceRefs: row.source_refs, vectorHash: row.vector_hash, dimensions: Number(row.dimensions), vector: row.embedding.map(Number), importance: Number(row.importance), invalidated: Boolean(row.invalidation_event_id) }));
}

export async function createAgentVectorIndexProfile(input) {
  const existing = await query("SELECT * FROM agent_vector_index_profiles WHERE idempotency_key = $1", [input.idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].profile_hash !== input.profileHash) throw new Error("Vector Index Profile idempotency conflict");
    return mapProfile(existing.rows[0]);
  }
  const result = await query(
    `INSERT INTO agent_vector_index_profiles (
      id, embedding_profile_id, embedding_profile_version, adapter_version,
      schema_version, backend, index_mode, dimensions, distance_metric,
      normalization, endpoint_hash, extension_version, profile, profile_hash,
      reason, researcher_confirmed, created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, 'pgvector', 'exact', $6, 'cosine', 'l2',
      $7, $8, $9::jsonb, $10, $11, TRUE, $12, $13) RETURNING *`,
    [makeId("VIDXP"), input.embeddingProfileId, Number(input.embeddingProfileVersion), input.adapterVersion,
      input.schemaVersion, Number(input.dimensions), input.endpointHash, input.extensionVersion,
      JSON.stringify(input.profile), input.profileHash, input.reason, input.createdBy || "researcher", input.idempotencyKey]
  );
  return mapProfile(result.rows[0]);
}

export async function getAgentVectorIndexProfile(profileId) {
  const result = await query("SELECT * FROM agent_vector_index_profiles WHERE id = $1", [profileId]);
  if (!result.rowCount) throw new Error("Vector Index Profile not found");
  return mapProfile(result.rows[0]);
}

export async function recordAgentVectorIndexBuild(input) {
  const buildHash = stableHash({ profileId: input.profileId, sourceSnapshotHash: input.sourceSnapshot.sourceSnapshotHash, derivativeSnapshotHash: input.derivativeSnapshot.snapshotHash, verificationHash: input.verification.verificationHash });
  const existing = await query("SELECT * FROM agent_vector_index_builds WHERE idempotency_key = $1", [input.idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].build_hash !== buildHash) throw new Error("Vector Index Build idempotency conflict");
    return mapBuild(existing.rows[0]);
  }
  const sourceIds = input.sourceSnapshot.records.map((record) => record.embeddingId);
  const indexedIds = input.derivativeSnapshot.records.map((record) => record.embeddingId);
  const invalidatedIds = input.sourceSnapshot.records.filter((record) => record.invalidated).map((record) => record.embeddingId);
  const result = await query(
    `INSERT INTO agent_vector_index_builds (
      id, profile_id, source_snapshot_hash, derivative_snapshot_hash,
      source_embedding_ids, indexed_embedding_ids, invalidated_embedding_ids,
      source_record_count, indexed_record_count, invalidated_record_count,
      status, verification, verification_hash, build_hash, reason,
      researcher_confirmed, created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8, $9, $10,
      $11, $12::jsonb, $13, $14, $15, TRUE, $16, $17) RETURNING *`,
    [makeId("VIDXB"), input.profileId, input.sourceSnapshot.sourceSnapshotHash, input.derivativeSnapshot.snapshotHash,
      JSON.stringify(sourceIds), JSON.stringify(indexedIds), JSON.stringify(invalidatedIds), input.sourceSnapshot.recordCount,
      indexedIds.length, input.sourceSnapshot.invalidatedCount, input.verification.status,
      JSON.stringify(input.verification), input.verification.verificationHash, buildHash, input.reason,
      input.createdBy || "researcher", input.idempotencyKey]
  );
  return mapBuild(result.rows[0]);
}

export async function getAgentVectorIndexBuild(buildId) {
  const result = await query("SELECT * FROM agent_vector_index_builds WHERE id = $1", [buildId]);
  if (!result.rowCount) throw new Error("Vector Index Build not found");
  return mapBuild(result.rows[0]);
}

export async function recordAgentVectorIndexParityRun(input) {
  const existing = await query("SELECT * FROM agent_vector_index_parity_runs WHERE idempotency_key = $1", [input.idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].parity_hash !== input.parity.parityHash) throw new Error("Vector Index Parity idempotency conflict");
    return mapParity(existing.rows[0]);
  }
  const result = await query(
    `INSERT INTO agent_vector_index_parity_runs (
      id, profile_id, build_id, query_embedding_ids, query_vector_hashes,
      status, metrics, gates, results, parity_hash, reason,
      researcher_confirmed, created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7::jsonb, $8::jsonb,
      $9::jsonb, $10, $11, TRUE, $12, $13) RETURNING *`,
    [makeId("VIDXQ"), input.profileId, input.buildId, JSON.stringify(input.queryEmbeddingIds),
      JSON.stringify(input.queryVectorHashes), input.parity.status, JSON.stringify(input.parity.metrics),
      JSON.stringify(input.parity.gates), JSON.stringify(input.results), input.parity.parityHash,
      input.reason, input.createdBy || "researcher", input.idempotencyKey]
  );
  return mapParity(result.rows[0]);
}

export async function getAgentVectorIndexParityRun(parityRunId) {
  const result = await query("SELECT * FROM agent_vector_index_parity_runs WHERE id = $1", [parityRunId]);
  if (!result.rowCount) throw new Error("Vector Index Parity Run not found");
  return mapParity(result.rows[0]);
}

export async function recordAgentVectorIndexDeploymentDecision(input) {
  let stored;
  await withTransaction(async (client) => {
    const existing = await client.query("SELECT * FROM agent_vector_index_deployment_decisions WHERE idempotency_key = $1", [input.idempotencyKey]);
    if (existing.rowCount) {
      if (existing.rows[0].decision_hash !== input.decision.decisionHash) throw new Error("Vector Index Deployment idempotency conflict");
      stored = existing.rows[0];
      return;
    }
    const bound = await client.query(
      `SELECT profile.profile_hash, build.build_hash, build.status AS build_status,
        parity.parity_hash, parity.status AS parity_status
       FROM agent_vector_index_profiles profile
       JOIN agent_vector_index_builds build ON build.id = $2 AND build.profile_id = profile.id
       JOIN agent_vector_index_parity_runs parity ON parity.id = $3 AND parity.build_id = build.id AND parity.profile_id = profile.id
       WHERE profile.id = $1 FOR SHARE`, [input.profileId, input.buildId, input.parityRunId]
    );
    if (!bound.rowCount || bound.rows[0].profile_hash !== input.decision.profileHash || bound.rows[0].build_hash !== input.decision.buildHash || bound.rows[0].parity_hash !== input.decision.parityHash) throw new Error("Vector Index Deployment binding is stale or invalid");
    if (input.decision.action === "activate" && (bound.rows[0].build_status !== "passed" || bound.rows[0].parity_status !== "passed")) throw new Error("Vector Index activation requires passing Build and Parity");
    const result = await client.query(
      `INSERT INTO agent_vector_index_deployment_decisions (
        id, profile_id, build_id, parity_run_id, action, expected_profile_hash,
        expected_build_hash, expected_parity_hash, decision_hash, reason,
        researcher_confirmed, created_by, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE, $11, $12) RETURNING *`,
      [makeId("VIDXD"), input.profileId, input.buildId, input.parityRunId, input.decision.action,
        input.decision.profileHash, input.decision.buildHash, input.decision.parityHash,
        input.decision.decisionHash, input.decision.reason, input.createdBy || "researcher", input.idempotencyKey]
    );
    stored = result.rows[0];
  });
  return mapDecision(stored);
}

export async function getActiveAgentVectorIndexDeployment(embeddingProfileId, embeddingProfileVersion) {
  const result = await query(
    `SELECT decision.*, profile.profile_hash, profile.embedding_profile_id,
      profile.embedding_profile_version, profile.dimensions, profile.endpoint_hash,
      build.build_hash, build.source_snapshot_hash, build.derivative_snapshot_hash,
      parity.parity_hash
     FROM agent_vector_index_profiles profile
     JOIN LATERAL (
       SELECT * FROM agent_vector_index_deployment_decisions item
       WHERE item.profile_id = profile.id ORDER BY item.sequence DESC LIMIT 1
     ) decision ON TRUE
     JOIN agent_vector_index_builds build ON build.id = decision.build_id AND build.status = 'passed'
     JOIN agent_vector_index_parity_runs parity ON parity.id = decision.parity_run_id AND parity.status = 'passed'
     WHERE profile.embedding_profile_id = $1 AND profile.embedding_profile_version = $2
       AND decision.action = 'activate'
     ORDER BY decision.sequence DESC LIMIT 1`, [embeddingProfileId, Number(embeddingProfileVersion)]
  );
  if (!result.rowCount) return null;
  const row = result.rows[0];
  return { decision: mapDecision(row), profile: { id: row.profile_id, profileHash: row.profile_hash, embeddingProfileId: row.embedding_profile_id, embeddingProfileVersion: Number(row.embedding_profile_version), dimensions: Number(row.dimensions), endpointHash: row.endpoint_hash }, build: { id: row.build_id, buildHash: row.build_hash, sourceSnapshotHash: row.source_snapshot_hash, derivativeSnapshotHash: row.derivative_snapshot_hash }, parity: { id: row.parity_run_id, parityHash: row.parity_hash } };
}

export async function listAgentVectorIndexLedger() {
  const [profiles, builds, parities, decisions] = await Promise.all([
    query("SELECT * FROM agent_vector_index_profiles ORDER BY created_at DESC"),
    query("SELECT * FROM agent_vector_index_builds ORDER BY sequence DESC"),
    query("SELECT * FROM agent_vector_index_parity_runs ORDER BY sequence DESC"),
    query("SELECT * FROM agent_vector_index_deployment_decisions ORDER BY sequence DESC")
  ]);
  return { profiles: profiles.rows.map(mapProfile), builds: builds.rows.map(mapBuild), parities: parities.rows.map(mapParity), decisions: decisions.rows.map(mapDecision) };
}
