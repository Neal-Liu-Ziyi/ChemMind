import crypto from "node:crypto";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function mapObservation(row) {
  return { id: row.id, sequence: Number(row.sequence), runId: row.run_id, projectId: row.project_id, programId: row.program_id, runStateVersion: Number(row.run_state_version), adapterVersion: row.adapter_version, verifierVersion: row.verifier_version, diagnosticLevel: row.diagnostic_level, kinds: row.kinds, observation: row.observation, observationHash: row.observation_hash, verification: row.verification, verificationHash: row.verification_hash, reason: row.reason, createdBy: row.created_by, researcherConfirmed: row.researcher_confirmed, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

export async function recordAgentEnvironmentObservation({ observation, verification, reason, createdBy = "harness", researcherConfirmed, idempotencyKey }) {
  if (researcherConfirmed !== true || verification?.status !== "passed" || verification?.observationHash !== observation?.observationHash) throw new Error("Environment Observation requires researcher confirmation and passing Verification");
  const existing = await query("SELECT * FROM agent_environment_observations WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].observation_hash !== observation.observationHash || existing.rows[0].verification_hash !== verification.verificationHash) throw new Error("Environment Observation idempotency conflict");
    return mapObservation(existing.rows[0]);
  }
  const result = await query(
    `INSERT INTO agent_environment_observations (
      id, run_id, project_id, program_id, run_state_version, adapter_version,
      verifier_version, diagnostic_level, kinds, observation, observation_hash,
      verification, verification_hash, reason, created_by, researcher_confirmed,
      idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'read-only', $8::jsonb, $9::jsonb,
      $10, $11::jsonb, $12, $13, $14, TRUE, $15)
    RETURNING *`,
    [makeId("ENVOBS"), observation.runId, observation.projectId, observation.programId,
      observation.runStateVersion, observation.adapterVersion, verification.verifierVersion,
      JSON.stringify(observation.kinds), JSON.stringify(observation), observation.observationHash,
      JSON.stringify(verification), verification.verificationHash, reason, createdBy, idempotencyKey]
  );
  return mapObservation(result.rows[0]);
}

export async function listRunAgentEnvironmentObservations(runId) {
  const result = await query("SELECT * FROM agent_environment_observations WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapObservation);
}
