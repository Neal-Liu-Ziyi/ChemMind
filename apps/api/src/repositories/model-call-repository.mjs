import crypto from "node:crypto";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;

export async function recordModelCall({
  runId = null,
  stepId = null,
  contextManifestId = null,
  contextEvaluationId = null,
  routingDecisionId = null,
  result,
  status = result ? "completed" : "failed",
  errorCode = null
}) {
  const usage = result?.usage || {};
  const response = await query(
    `INSERT INTO agent_model_calls (
      id, run_id, step_id, context_manifest_id, provider, protocol, model,
      request_hash, response_hash, status, input_tokens, output_tokens,
      tool_call_count, error_code, routing_decision_id, context_evaluation_id
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
    RETURNING *`,
    [
      makeId("MOD"), runId, stepId, contextManifestId,
      result?.provider || "openai-compatible", result?.protocol || "responses",
      result?.model || "unknown", result?.requestHash || "sha256:unknown",
      result?.responseHash || null, status,
      Number.isInteger(usage.input_tokens) ? usage.input_tokens : null,
      Number.isInteger(usage.output_tokens) ? usage.output_tokens : null,
      Array.isArray(result?.toolCalls) ? result.toolCalls.length : 0,
      errorCode,
      routingDecisionId,
      contextEvaluationId
    ]
  );
  return {
    id: response.rows[0].id,
    sequence: Number(response.rows[0].sequence),
    status: response.rows[0].status,
    requestHash: response.rows[0].request_hash,
    responseHash: response.rows[0].response_hash
  };
}

export async function listRunModelCalls(runId) {
  const result = await query(
    `SELECT id, sequence, step_id, context_manifest_id, provider, protocol,
      model, request_hash, response_hash, status, input_tokens, output_tokens,
      tool_call_count, error_code, routing_decision_id, context_evaluation_id, created_at
     FROM agent_model_calls WHERE run_id = $1 ORDER BY sequence`,
    [runId]
  );
  return result.rows.map((row) => ({
    id: row.id,
    sequence: Number(row.sequence),
    stepId: row.step_id,
    contextManifestId: row.context_manifest_id,
    provider: row.provider,
    protocol: row.protocol,
    model: row.model,
    requestHash: row.request_hash,
    responseHash: row.response_hash,
    status: row.status,
    inputTokens: row.input_tokens == null ? null : Number(row.input_tokens),
    outputTokens: row.output_tokens == null ? null : Number(row.output_tokens),
    toolCallCount: Number(row.tool_call_count),
    errorCode: row.error_code,
    routingDecisionId: row.routing_decision_id,
    contextEvaluationId: row.context_evaluation_id,
    createdAt: new Date(row.created_at).toISOString()
  }));
}
