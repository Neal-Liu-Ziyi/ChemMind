import crypto from "node:crypto";
import { query } from "./database.mjs";

const makeId = () => `MPA-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function mapEvent(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    routingDecisionId: row.routing_decision_id,
    runId: row.run_id,
    stepId: row.step_id,
    contextManifestId: row.context_manifest_id,
    attemptNumber: Number(row.attempt_number),
    profileId: row.profile_id,
    profileVersion: Number(row.profile_version),
    profileHash: row.profile_hash,
    fallback: row.fallback,
    previousProfileId: row.previous_profile_id,
    triggerErrorCode: row.trigger_error_code,
    eventType: row.event_type,
    errorCode: row.error_code,
    requestHash: row.request_hash,
    responseHash: row.response_hash,
    inputTokens: row.input_tokens == null ? null : Number(row.input_tokens),
    outputTokens: row.output_tokens == null ? null : Number(row.output_tokens),
    eventHash: row.event_hash,
    createdBy: row.created_by,
    createdAt: iso(row.created_at)
  };
}

export async function listRunModelProviderAttemptEvents(runId) {
  const result = await query(
    "SELECT * FROM agent_model_provider_attempt_events WHERE run_id = $1 ORDER BY sequence",
    [runId]
  );
  return result.rows.map(mapEvent);
}

export async function appendModelProviderAttemptEvent(input) {
  const existing = await query(
    `SELECT * FROM agent_model_provider_attempt_events
     WHERE routing_decision_id = $1 AND attempt_number = $2 AND event_type = $3`,
    [input.routingDecisionId, input.attemptNumber, input.eventType]
  );
  if (existing.rowCount) {
    if (existing.rows[0].event_hash !== input.eventHash) {
      throw new Error("Model Provider Attempt Event idempotency conflict");
    }
    return { event: mapEvent(existing.rows[0]), created: false };
  }
  const result = await query(
    `INSERT INTO agent_model_provider_attempt_events (
      id, routing_decision_id, run_id, step_id, context_manifest_id,
      attempt_number, profile_id, profile_version, profile_hash, fallback,
      previous_profile_id, trigger_error_code, event_type, error_code,
      request_hash, response_hash, input_tokens, output_tokens, event_hash
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
      $15, $16, $17, $18, $19
    ) ON CONFLICT (routing_decision_id, attempt_number, event_type) DO NOTHING
    RETURNING *`,
    [
      makeId(),
      input.routingDecisionId,
      input.runId,
      input.stepId,
      input.contextManifestId,
      input.attemptNumber,
      input.profileId,
      input.profileVersion,
      input.profileHash,
      input.fallback === true,
      input.previousProfileId,
      input.triggerErrorCode,
      input.eventType,
      input.errorCode,
      input.requestHash,
      input.responseHash,
      input.inputTokens,
      input.outputTokens,
      input.eventHash
    ]
  );
  if (result.rowCount) return { event: mapEvent(result.rows[0]), created: true };
  const conflict = await query(
    `SELECT * FROM agent_model_provider_attempt_events
     WHERE (routing_decision_id = $1 AND attempt_number = $2 AND event_type = $3)
        OR event_hash = $4
     ORDER BY sequence LIMIT 1`,
    [input.routingDecisionId, input.attemptNumber, input.eventType, input.eventHash]
  );
  if (!conflict.rowCount || conflict.rows[0].event_hash !== input.eventHash) {
    throw new Error("Model Provider Attempt Event concurrent content conflict");
  }
  return { event: mapEvent(conflict.rows[0]), created: false };
}
