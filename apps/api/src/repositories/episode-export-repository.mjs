import { query } from "./database.mjs";

const iso = (value) => value == null ? null : new Date(value).toISOString();

function mapExport(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    episodeId: row.episode_id,
    runId: row.run_id,
    projectId: row.project_id,
    exportVersion: row.export_version,
    episodeManifestHash: row.episode_manifest_hash,
    fileManifest: row.file_manifest,
    fileCount: Number(row.file_count),
    totalBytes: Number(row.total_bytes),
    bundleHash: row.bundle_hash,
    storageRef: row.storage_ref,
    reason: row.reason,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

export function toPublicEpisodeFileExport(record) {
  const { storageRef, idempotencyKey, ...publicRecord } = record;
  return publicRecord;
}

export async function getEpisodeFileExport(exportId) {
  const result = await query("SELECT * FROM agent_episode_file_exports WHERE id = $1", [exportId]);
  if (!result.rowCount) throw new Error("Episode File Export not found");
  return mapExport(result.rows[0]);
}

export async function getEpisodeFileExportByIdempotencyKey(idempotencyKey) {
  const result = await query(
    "SELECT * FROM agent_episode_file_exports WHERE idempotency_key = $1",
    [idempotencyKey]
  );
  return result.rowCount ? mapExport(result.rows[0]) : null;
}

export async function getEpisodeFileExportByBundle(episodeId, bundleHash) {
  const result = await query(
    `SELECT * FROM agent_episode_file_exports
     WHERE episode_id = $1 AND bundle_hash = $2`,
    [episodeId, bundleHash]
  );
  return result.rowCount ? mapExport(result.rows[0]) : null;
}

export async function listEpisodeFileExports(episodeId) {
  const result = await query(
    "SELECT * FROM agent_episode_file_exports WHERE episode_id = $1 ORDER BY sequence",
    [episodeId]
  );
  return result.rows.map(mapExport);
}

export async function listRunEpisodeFileExports(runId) {
  const result = await query(
    "SELECT * FROM agent_episode_file_exports WHERE run_id = $1 ORDER BY sequence",
    [runId]
  );
  return result.rows.map(mapExport);
}

export async function createEpisodeFileExportRecord(input) {
  const existing = await query(
    `SELECT * FROM agent_episode_file_exports
     WHERE idempotency_key = $1 OR (episode_id = $2 AND bundle_hash = $3)
     ORDER BY sequence LIMIT 1`,
    [input.idempotencyKey, input.episodeId, input.bundleHash]
  );
  if (existing.rowCount) {
    const record = mapExport(existing.rows[0]);
    if (record.episodeId !== input.episodeId
      || record.runId !== input.runId
      || record.episodeManifestHash !== input.episodeManifestHash
      || record.bundleHash !== input.bundleHash) {
      throw new Error("Episode File Export idempotency or content conflict");
    }
    return { exportRecord: record, created: false };
  }
  const result = await query(
    `INSERT INTO agent_episode_file_exports (
      id, episode_id, run_id, project_id, export_version,
      episode_manifest_hash, file_manifest, file_count, total_bytes,
      bundle_hash, storage_ref, reason, researcher_confirmed, created_by,
      idempotency_key
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12,
      TRUE, 'researcher', $13
    ) ON CONFLICT DO NOTHING
    RETURNING *`,
    [
      input.id,
      input.episodeId,
      input.runId,
      input.projectId,
      input.exportVersion,
      input.episodeManifestHash,
      JSON.stringify(input.fileManifest),
      input.fileManifest.length,
      input.totalBytes,
      input.bundleHash,
      input.storageRef,
      input.reason,
      input.idempotencyKey
    ]
  );
  if (result.rowCount) return { exportRecord: mapExport(result.rows[0]), created: true };
  const conflict = await query(
    `SELECT * FROM agent_episode_file_exports
     WHERE id = $1 OR idempotency_key = $2 OR storage_ref = $3
       OR (episode_id = $4 AND bundle_hash = $5)
     ORDER BY sequence LIMIT 1`,
    [input.id, input.idempotencyKey, input.storageRef, input.episodeId, input.bundleHash]
  );
  if (!conflict.rowCount) throw new Error("Episode File Export concurrent insert was not recoverable");
  const record = mapExport(conflict.rows[0]);
  if (record.episodeId !== input.episodeId
    || record.runId !== input.runId
    || record.episodeManifestHash !== input.episodeManifestHash
    || record.bundleHash !== input.bundleHash) {
    throw new Error("Episode File Export concurrent content conflict");
  }
  return { exportRecord: record, created: false };
}
