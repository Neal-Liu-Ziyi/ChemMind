import crypto from "node:crypto";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function mapDrift(row) {
  return { id: row.id, sequence: Number(row.sequence), profileId: row.profile_id, parentProfileVersion: Number(row.parent_profile_version), candidateProfileVersion: Number(row.candidate_profile_version), driftVersion: row.drift_version, executionMode: row.execution_mode, parentProfileContentHash: row.parent_profile_content_hash, candidateProfileContentHash: row.candidate_profile_content_hash, parentSetId: row.parent_set_id, candidateSetId: row.candidate_set_id, parentSetHash: row.parent_set_hash, candidateSetHash: row.candidate_set_hash, matchedBenchmarkKeys: row.matched_benchmark_keys, thresholdPolicy: row.threshold_policy, metrics: row.metrics, gates: row.gates, externalCalls: row.external_calls, status: row.status, harmfulGuideline: row.harmful_guideline, driftHash: row.drift_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

function mapRollback(row) {
  return { id: row.id, sequence: Number(row.sequence), runId: row.run_id, projectId: row.project_id, profileId: row.profile_id, currentProfileVersion: Number(row.current_profile_version), targetProfileVersion: Number(row.target_profile_version), currentProfileContentHash: row.current_profile_content_hash, targetProfileContentHash: row.target_profile_content_hash, targetProfileDecisionId: row.target_profile_decision_id, driftEvaluationId: row.drift_evaluation_id, driftHash: row.drift_hash, checkpointId: row.checkpoint_id, checkpointHash: row.checkpoint_hash, resumeEventId: row.resume_event_id, resumeHash: row.resume_hash, rollbackVersion: row.rollback_version, receipt: row.receipt, rollbackHash: row.rollback_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

export async function getCompressionProfileDriftEvaluation(driftId) {
  const result = await query("SELECT * FROM agent_compression_profile_drift_evaluations WHERE id = $1", [driftId]);
  if (!result.rowCount) throw new Error("Compression Profile Drift Evaluation not found");
  return mapDrift(result.rows[0]);
}

export async function getCompressionProfileDriftByIdempotencyKey(idempotencyKey) {
  if (!idempotencyKey) return null;
  const result = await query("SELECT * FROM agent_compression_profile_drift_evaluations WHERE idempotency_key = $1", [idempotencyKey]);
  return result.rowCount ? mapDrift(result.rows[0]) : null;
}

export async function listCompressionProfileDriftEvaluations() {
  const result = await query("SELECT * FROM agent_compression_profile_drift_evaluations ORDER BY sequence DESC");
  return result.rows.map(mapDrift);
}

export async function listRunCompressionProfileDriftEvaluations(runId) {
  const result = await query(
    `SELECT drift.* FROM agent_compression_profile_drift_evaluations drift
     JOIN agent_compression_evaluation_sets parent_set ON parent_set.id = drift.parent_set_id
     JOIN agent_compression_evaluation_sets candidate_set ON candidate_set.id = drift.candidate_set_id
     WHERE parent_set.source_run_ids @> $1::jsonb OR candidate_set.source_run_ids @> $1::jsonb
     ORDER BY drift.sequence`,
    [JSON.stringify([runId])]
  );
  return result.rows.map(mapDrift);
}

export async function createCompressionProfileDriftEvaluationRecord(input) {
  const existing = await getCompressionProfileDriftByIdempotencyKey(input.idempotencyKey);
  if (existing) {
    if (existing.profileId !== input.profileId || existing.candidateProfileVersion !== input.candidateProfileVersion || existing.driftHash !== input.driftHash) throw new Error("Compression Profile Drift idempotency conflict");
    return { drift: existing, created: false };
  }
  const result = await query(
    `INSERT INTO agent_compression_profile_drift_evaluations (
      id, profile_id, parent_profile_version, candidate_profile_version,
      drift_version, execution_mode, parent_profile_content_hash,
      candidate_profile_content_hash, parent_set_id, candidate_set_id,
      parent_set_hash, candidate_set_hash, matched_benchmark_keys,
      threshold_policy, metrics, gates, external_calls, status,
      harmful_guideline, drift_hash, reason, researcher_confirmed,
      created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, 'replay-only', $6, $7, $8, $9, $10,
      $11, $12::jsonb, $13::jsonb, $14::jsonb, $15::jsonb, $16::jsonb,
      $17, $18, $19, $20, TRUE, 'researcher', $21) RETURNING *`,
    [makeId("CPDR"), input.profileId, input.parentProfileVersion,
      input.candidateProfileVersion, input.driftVersion,
      input.parentProfileContentHash, input.candidateProfileContentHash,
      input.parentSetId, input.candidateSetId, input.parentSetHash,
      input.candidateSetHash, JSON.stringify(input.matchedBenchmarkKeys),
      JSON.stringify(input.thresholdPolicy), JSON.stringify(input.metrics),
      JSON.stringify(input.gates), JSON.stringify(input.externalCalls),
      input.status, input.harmfulGuideline, input.driftHash, input.reason,
      input.idempotencyKey]
  );
  return { drift: mapDrift(result.rows[0]), created: true };
}

export async function getCompressionProfileRollbackByIdempotencyKey(idempotencyKey) {
  if (!idempotencyKey) return null;
  const result = await query("SELECT * FROM agent_compression_profile_rollbacks WHERE idempotency_key = $1", [idempotencyKey]);
  return result.rowCount ? mapRollback(result.rows[0]) : null;
}

export async function listRunCompressionProfileRollbacks(runId) {
  const result = await query("SELECT * FROM agent_compression_profile_rollbacks WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapRollback);
}

export async function listCompressionProfileRollbacks() {
  const result = await query("SELECT * FROM agent_compression_profile_rollbacks ORDER BY sequence DESC");
  return result.rows.map(mapRollback);
}

export async function createCompressionProfileRollbackRecord(input) {
  const existing = await getCompressionProfileRollbackByIdempotencyKey(input.idempotencyKey);
  if (existing) {
    if (existing.runId !== input.runId || existing.currentProfileVersion !== input.currentProfileVersion || existing.rollbackHash !== input.rollbackHash) throw new Error("Compression Profile Rollback idempotency conflict");
    return { rollback: existing, created: false };
  }
  const result = await query(
    `INSERT INTO agent_compression_profile_rollbacks (
      id, run_id, project_id, profile_id, current_profile_version,
      target_profile_version, current_profile_content_hash,
      target_profile_content_hash, target_profile_decision_id,
      drift_evaluation_id, drift_hash, checkpoint_id, checkpoint_hash,
      resume_event_id, resume_hash, rollback_version, receipt,
      rollback_hash, reason, researcher_confirmed, created_by,
      idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
      $13, $14, $15, $16, $17::jsonb, $18, $19, TRUE, 'researcher', $20)
    ON CONFLICT (profile_id, current_profile_version) DO NOTHING RETURNING *`,
    [makeId("CPRB"), input.runId, input.projectId, input.profileId,
      input.currentProfileVersion, input.targetProfileVersion,
      input.currentProfileContentHash, input.targetProfileContentHash,
      input.targetProfileDecisionId, input.driftEvaluationId, input.driftHash,
      input.checkpointId, input.checkpointHash, input.resumeEventId,
      input.resumeHash, input.rollbackVersion, JSON.stringify(input.receipt),
      input.rollbackHash, input.reason, input.idempotencyKey]
  );
  if (result.rowCount) return { rollback: mapRollback(result.rows[0]), created: true };
  const bound = await query("SELECT * FROM agent_compression_profile_rollbacks WHERE profile_id = $1 AND current_profile_version = $2", [input.profileId, input.currentProfileVersion]);
  if (!bound.rowCount || bound.rows[0].rollback_hash !== input.rollbackHash) throw new Error("Compression Profile version already has another Rollback");
  return { rollback: mapRollback(bound.rows[0]), created: false };
}
