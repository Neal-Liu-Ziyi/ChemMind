import crypto from "node:crypto";
import { query, withTransaction } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function mapProfile(row) {
  return {
    id: row.id,
    version: Number(row.version),
    profileRef: `${row.id}-v${Number(row.version)}`,
    status: row.status,
    effectiveStatus: row.status,
    profileType: row.profile_type,
    agentRole: row.agent_role,
    observationType: row.observation_type,
    guidelines: row.guidelines,
    preservedInvariantTypes: row.preserved_invariant_types,
    removedCategories: row.removed_categories,
    preservationContractVersion: row.preservation_contract_version,
    parentVersion: row.parent_version == null ? null : Number(row.parent_version),
    contentHash: row.content_hash,
    reason: row.reason,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

function mapRecord(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    projectId: row.project_id,
    profileId: row.profile_id,
    profileVersion: Number(row.profile_version),
    profileRef: `${row.profile_id}-v${Number(row.profile_version)}`,
    compressionType: row.compression_type,
    contextManifestId: row.context_manifest_id,
    compressorKind: row.compressor_kind,
    compressorProvider: row.compressor_provider,
    compressorModelVersion: row.compressor_model_version,
    sourceEventIds: row.source_event_ids,
    preservationContractVersion: row.preservation_contract_version,
    preservationContractHash: row.preservation_contract_hash,
    preservedInvariantTypes: row.preserved_invariant_types,
    removedCategories: row.removed_categories,
    inputHash: row.input_hash,
    outputHash: row.output_hash,
    tokensBefore: Number(row.tokens_before),
    tokensAfter: Number(row.tokens_after),
    validationStatus: row.validation_status,
    checkpointId: row.checkpoint_id,
    externalCalls: row.external_calls,
    recordHash: row.record_hash,
    reason: row.reason,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

export async function createContextCompressionProfileRecord(input) {
  let stored;
  await withTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [input.profileId]);
    const existing = await client.query("SELECT * FROM agent_context_compression_profiles WHERE idempotency_key = $1", [input.idempotencyKey]);
    if (existing.rowCount) {
      if (existing.rows[0].content_hash !== input.contentHash) throw new Error("Compression Profile idempotency conflict");
      stored = existing.rows[0];
      return;
    }
    const latest = await client.query("SELECT version FROM agent_context_compression_profiles WHERE id = $1 ORDER BY version DESC LIMIT 1 FOR UPDATE", [input.profileId]);
    const version = Number(latest.rows[0]?.version || 0) + 1;
    if ((version === 1 && input.parentVersion != null) || (version > 1 && Number(input.parentVersion) !== version - 1)) throw new Error("Compression Profile parent version does not match the latest immutable version");
    const result = await client.query(
      `INSERT INTO agent_context_compression_profiles (
        id, version, status, profile_type, agent_role, observation_type,
        guidelines, preserved_invariant_types, removed_categories,
        preservation_contract_version, parent_version, content_hash, reason,
        researcher_confirmed, created_by, idempotency_key
      ) VALUES ($1, $2, 'evaluation', $3, $4, $5, $6::jsonb, $7::jsonb,
        $8::jsonb, $9, $10, $11, $12, TRUE, $13, $14)
      RETURNING *`,
      [input.profileId, version, input.profileType, input.agentRole,
        input.observationType, JSON.stringify(input.guidelines),
        JSON.stringify(input.preservedInvariantTypes), JSON.stringify(input.removedCategories),
        input.preservationContractVersion, input.parentVersion, input.contentHash,
        input.reason, input.createdBy || "researcher", input.idempotencyKey]
    );
    stored = result.rows[0];
  });
  return mapProfile(stored);
}

export async function getContextCompressionProfile(profileId, version = null) {
  const result = version == null
    ? await query("SELECT * FROM agent_context_compression_profiles WHERE id = $1 ORDER BY version DESC LIMIT 1", [profileId])
    : await query("SELECT * FROM agent_context_compression_profiles WHERE id = $1 AND version = $2", [profileId, version]);
  if (!result.rowCount) throw new Error("Compression Profile not found");
  return mapProfile(result.rows[0]);
}

export async function listContextCompressionProfiles() {
  const result = await query("SELECT * FROM agent_context_compression_profiles ORDER BY id, version DESC");
  return result.rows.map(mapProfile);
}

export async function createContextCompressionRecord(input) {
  const existing = await query("SELECT * FROM agent_context_compression_records WHERE idempotency_key = $1", [input.idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].record_hash !== input.recordHash || existing.rows[0].run_id !== input.runId) throw new Error("Context Compression Record idempotency conflict");
    return { record: mapRecord(existing.rows[0]), created: false };
  }
  const result = await query(
    `INSERT INTO agent_context_compression_records (
      id, run_id, project_id, profile_id, profile_version, compression_type,
      context_manifest_id, compressor_kind, compressor_provider,
      compressor_model_version, source_event_ids, preservation_contract_version,
      preservation_contract_hash, preserved_invariant_types, removed_categories,
      input_hash, output_hash, tokens_before, tokens_after, validation_status,
      checkpoint_id, external_calls, record_hash, reason, researcher_confirmed,
      created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12,
      $13, $14::jsonb, $15::jsonb, $16, $17, $18, $19, $20, $21,
      $22::jsonb, $23, $24, TRUE, $25, $26)
    ON CONFLICT (context_manifest_id, compression_type) DO NOTHING
    RETURNING *`,
    [makeId("CMPR"), input.runId, input.projectId, input.profileId,
      input.profileVersion, input.compressionType, input.contextManifestId,
      input.compressorKind, input.compressorProvider, input.compressorModelVersion,
      JSON.stringify(input.sourceEventIds), input.preservationContractVersion,
      input.preservationContractHash, JSON.stringify(input.preservedInvariantTypes),
      JSON.stringify(input.removedCategories), input.inputHash, input.outputHash,
      input.tokensBefore, input.tokensAfter, input.validationStatus,
      input.checkpointId, JSON.stringify(input.externalCalls), input.recordHash,
      input.reason, input.createdBy || "researcher", input.idempotencyKey]
  );
  if (result.rowCount) return { record: mapRecord(result.rows[0]), created: true };
  const bound = await query("SELECT * FROM agent_context_compression_records WHERE context_manifest_id = $1 AND compression_type = $2", [input.contextManifestId, input.compressionType]);
  if (!bound.rowCount || bound.rows[0].record_hash !== input.recordHash) throw new Error("Context Manifest compression slot is already bound to another record");
  return { record: mapRecord(bound.rows[0]), created: false };
}

export async function getContextCompressionRecord(recordId) {
  const result = await query("SELECT * FROM agent_context_compression_records WHERE id = $1", [recordId]);
  if (!result.rowCount) throw new Error("Context Compression Record not found");
  return mapRecord(result.rows[0]);
}

export async function listRunContextCompressionRecords(runId) {
  const result = await query("SELECT * FROM agent_context_compression_records WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapRecord);
}

export async function getContextCompressionRuntimeCounts() {
  const result = await query("SELECT (SELECT COUNT(*)::integer FROM agent_context_compression_profiles) AS profile_count, (SELECT COUNT(*)::integer FROM agent_context_compression_records) AS record_count");
  return { profileCount: Number(result.rows[0].profile_count), recordCount: Number(result.rows[0].record_count) };
}
