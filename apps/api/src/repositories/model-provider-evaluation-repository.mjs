import crypto from "node:crypto";
import { query } from "./database.mjs";

const makeId = () => `MPE-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function mapEvaluation(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    profileId: row.profile_id,
    profileVersion: Number(row.profile_version),
    profileHash: row.profile_hash,
    protocol: row.protocol,
    modelRef: row.model_ref,
    endpointHash: row.endpoint_hash,
    evaluatorVersion: row.evaluator_version,
    requestHash: row.request_hash,
    responseHash: row.response_hash,
    inputTokens: row.input_tokens == null ? null : Number(row.input_tokens),
    outputTokens: row.output_tokens == null ? null : Number(row.output_tokens),
    status: row.status,
    evaluationHash: row.evaluation_hash,
    reason: row.reason,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    createdAt: iso(row.created_at)
  };
}

export async function createModelProviderAdapterEvaluation(input) {
  const existing = await query(
    "SELECT * FROM agent_model_provider_adapter_evaluations WHERE idempotency_key = $1",
    [input.idempotencyKey]
  );
  if (existing.rowCount) {
    if (existing.rows[0].evaluation_hash !== input.evaluationHash) {
      throw new Error("Model Provider Adapter Evaluation idempotency conflict");
    }
    return { evaluation: mapEvaluation(existing.rows[0]), created: false };
  }
  const result = await query(
    `INSERT INTO agent_model_provider_adapter_evaluations (
      id, profile_id, profile_version, profile_hash, protocol, model_ref,
      endpoint_hash, evaluator_version, request_hash, response_hash,
      input_tokens, output_tokens, status, evaluation_hash, reason,
      researcher_confirmed, created_by, idempotency_key
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
      $14, $15, TRUE, 'researcher', $16
    ) RETURNING *`,
    [
      makeId(), input.profileId, input.profileVersion, input.profileHash,
      input.protocol, input.modelRef, input.endpointHash, input.evaluatorVersion,
      input.requestHash, input.responseHash, input.inputTokens, input.outputTokens,
      input.status, input.evaluationHash, input.reason, input.idempotencyKey
    ]
  );
  return { evaluation: mapEvaluation(result.rows[0]), created: true };
}

export async function getModelProviderAdapterEvaluationByIdempotencyKey(idempotencyKey) {
  const result = await query(
    "SELECT * FROM agent_model_provider_adapter_evaluations WHERE idempotency_key = $1",
    [idempotencyKey]
  );
  return result.rowCount ? mapEvaluation(result.rows[0]) : null;
}

export async function listModelProviderAdapterEvaluations(profileId = null) {
  const result = profileId
    ? await query(
      "SELECT * FROM agent_model_provider_adapter_evaluations WHERE profile_id = $1 ORDER BY sequence",
      [profileId]
    )
    : await query("SELECT * FROM agent_model_provider_adapter_evaluations ORDER BY sequence");
  return result.rows.map(mapEvaluation);
}

export async function hasPassingModelProviderAdapterEvaluation(profileId, profileVersion) {
  const result = await query(
    `SELECT EXISTS (
      SELECT 1 FROM agent_model_provider_adapter_evaluations
      WHERE profile_id = $1 AND profile_version = $2 AND status = 'passed'
    ) AS passed`,
    [profileId, profileVersion]
  );
  return result.rows[0]?.passed === true;
}
