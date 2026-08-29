import crypto from "node:crypto";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value ? new Date(value).toISOString() : null;

function mapCheckpoint(row) {
  return { id: row.id, sequence: Number(row.sequence), runId: row.run_id, contextManifestId: row.context_manifest_id, checkpointVersion: row.checkpoint_version, runStateVersion: Number(row.run_state_version), runStatus: row.run_status, workflowProtocolId: row.workflow_protocol_id, workflowProtocolVersion: Number(row.workflow_protocol_version), snapshot: row.snapshot, checkpointHash: row.checkpoint_hash, preservationContractHash: row.preservation_contract_hash, nextGoal: row.next_goal, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

function mapResume(row) {
  return { id: row.id, sequence: Number(row.sequence), checkpointId: row.checkpoint_id, runId: row.run_id, resumeVersion: row.resume_version, resumedAtRunStateVersion: Number(row.resumed_at_run_state_version), receipt: row.receipt, resumeHash: row.resume_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

export async function createContextCheckpointRecord({ runId, contextManifestId, checkpointVersion, runStateVersion, runStatus, workflowProtocolId, workflowProtocolVersion, snapshot, checkpointHash, preservationContractHash, nextGoal, createdBy = "harness", idempotencyKey }) {
  const result = await query(
    `INSERT INTO agent_context_checkpoints (
      id, run_id, context_manifest_id, checkpoint_version, run_state_version,
      run_status, workflow_protocol_id, workflow_protocol_version, snapshot,
      checkpoint_hash, preservation_contract_hash, next_goal, created_by,
      idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11,
      $12, $13, $14)
    ON CONFLICT (idempotency_key) DO NOTHING RETURNING *`,
    [makeId("CCP"), runId, contextManifestId, checkpointVersion, runStateVersion,
      runStatus, workflowProtocolId, workflowProtocolVersion, JSON.stringify(snapshot),
      checkpointHash, preservationContractHash, nextGoal, createdBy, idempotencyKey]
  );
  if (result.rowCount) return { checkpoint: mapCheckpoint(result.rows[0]), created: true };
  const existing = await query("SELECT * FROM agent_context_checkpoints WHERE idempotency_key = $1", [idempotencyKey]);
  if (!existing.rowCount || existing.rows[0].checkpoint_hash !== checkpointHash) throw new Error("Context Checkpoint idempotency conflict");
  return { checkpoint: mapCheckpoint(existing.rows[0]), created: false };
}

export async function getContextCheckpoint(checkpointId) {
  const result = await query("SELECT * FROM agent_context_checkpoints WHERE id = $1", [checkpointId]);
  if (!result.rowCount) throw new Error("Context Checkpoint not found");
  return mapCheckpoint(result.rows[0]);
}

export async function recordContextCheckpointResume({ checkpointId, runId, resumeVersion, resumedAtRunStateVersion, receipt, resumeHash, reason, researcherConfirmed, idempotencyKey }) {
  const result = await query(
    `INSERT INTO agent_context_checkpoint_resume_events (
      id, checkpoint_id, run_id, resume_version, resumed_at_run_state_version,
      receipt, resume_hash, reason, researcher_confirmed, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10)
    ON CONFLICT (idempotency_key) DO NOTHING RETURNING *`,
    [makeId("CRE"), checkpointId, runId, resumeVersion, resumedAtRunStateVersion,
      JSON.stringify(receipt), resumeHash, reason, researcherConfirmed, idempotencyKey]
  );
  if (result.rowCount) return { resume: mapResume(result.rows[0]), created: true };
  const existing = await query("SELECT * FROM agent_context_checkpoint_resume_events WHERE idempotency_key = $1", [idempotencyKey]);
  if (!existing.rowCount || existing.rows[0].resume_hash !== resumeHash) throw new Error("Context Resume idempotency conflict");
  return { resume: mapResume(existing.rows[0]), created: false };
}

export async function listRunContextCheckpoints(runId) {
  const result = await query("SELECT * FROM agent_context_checkpoints WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapCheckpoint);
}

export async function listRunContextResumeEvents(runId) {
  const result = await query("SELECT * FROM agent_context_checkpoint_resume_events WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapResume);
}
