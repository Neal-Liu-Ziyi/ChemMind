import crypto from "node:crypto";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function mapCompletion(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    projectId: row.project_id,
    completionVersion: row.completion_version,
    eligible: row.eligible,
    outcome: row.outcome,
    reasons: row.reasons,
    unresolvedRequirementIds: row.unresolved_requirement_ids,
    pendingApprovalIds: row.pending_approval_ids,
    unresolvedFindingCount: Number(row.unresolved_finding_count),
    activeResources: Number(row.active_resources),
    outcomeRecordPresent: row.outcome_record_present,
    completionHash: row.completion_hash,
    reason: row.reason,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

function mapEpisode(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    projectId: row.project_id,
    packageVersion: row.package_version,
    manifest: row.manifest,
    manifestHash: row.manifest_hash,
    completionHash: row.completion_hash,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

export async function listRunCompletions(runId) {
  const result = await query("SELECT * FROM agent_completion_records WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapCompletion);
}

export async function listRunEpisodePackages(runId) {
  const result = await query("SELECT * FROM agent_episode_packages WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapEpisode);
}

export async function createCompletionRecord({ runId, projectId, completionVersion, eligible, outcome, reasons, unresolvedRequirementIds, pendingApprovalIds, unresolvedFindingCount, activeResources, outcomeRecordPresent, completionHash, reason, createdBy = "harness", idempotencyKey }) {
  const existing = await query("SELECT * FROM agent_completion_records WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].run_id !== runId || existing.rows[0].completion_hash !== completionHash) throw new Error("Completion idempotency key was used with different input");
    return { completion: mapCompletion(existing.rows[0]), created: false };
  }
  const result = await query(
    `INSERT INTO agent_completion_records (
      id, run_id, project_id, completion_version, eligible, outcome, reasons,
      unresolved_requirement_ids, pending_approval_ids, unresolved_finding_count,
      active_resources, outcome_record_present, completion_hash, reason,
      created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10,
      $11, $12, $13, $14, $15, $16)
    RETURNING *`,
    [makeId("CMP"), runId, projectId, completionVersion, eligible, outcome, JSON.stringify(reasons), JSON.stringify(unresolvedRequirementIds), JSON.stringify(pendingApprovalIds), unresolvedFindingCount, activeResources, outcomeRecordPresent, completionHash, reason, createdBy, idempotencyKey]
  );
  return { completion: mapCompletion(result.rows[0]), created: true };
}

export async function createEpisodePackage({ runId, projectId, packageVersion, manifest, manifestHash, completionHash, createdBy = "harness", idempotencyKey }) {
  const existing = await query("SELECT * FROM agent_episode_packages WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].run_id !== runId || existing.rows[0].manifest_hash !== manifestHash) throw new Error("Episode Package idempotency key was used with different input");
    return { episode: mapEpisode(existing.rows[0]), created: false };
  }
  const result = await query(
    `INSERT INTO agent_episode_packages (
      id, run_id, project_id, package_version, manifest, manifest_hash,
      completion_hash, created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9)
    RETURNING *`,
    [makeId("EPI"), runId, projectId, packageVersion, JSON.stringify(manifest), manifestHash, completionHash, createdBy, idempotencyKey]
  );
  return { episode: mapEpisode(result.rows[0]), created: true };
}
