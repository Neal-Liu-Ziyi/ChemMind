import crypto from "node:crypto";
import { getRolePermissionPolicy } from "@auto-r/agent";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function mapInvocation(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    requestId: row.request_id,
    runId: row.run_id,
    stepId: row.step_id,
    contextManifestId: row.context_manifest_id || null,
    contextEvaluationId: row.context_evaluation_id || null,
    projectId: row.project_id,
    agentId: row.agent_id,
    roleId: row.role_id,
    workerType: row.worker_type,
    workerVersion: row.worker_version,
    protocolVersion: row.protocol_version,
    operation: row.operation,
    outputSchema: row.output_schema,
    sideEffectLevel: row.side_effect_level,
    idempotencyKey: row.idempotency_key,
    status: row.status,
    requestHash: row.request_hash,
    responseHash: row.response_hash,
    isolationType: row.isolation_type,
    durationMs: row.duration_ms == null ? null : Number(row.duration_ms),
    artifactCount: Number(row.artifact_count),
    observationCount: Number(row.observation_count),
    uncertaintyCount: Number(row.uncertainty_count),
    errorCode: row.error_code,
    createdAt: iso(row.created_at)
  };
}

export async function verifyWorkerTaskBinding(task) {
  getRolePermissionPolicy(task.roleId);
  const result = await query(
    `SELECT run.project_id, run.state_version, run.status AS run_status,
      step.worker_role, step.status AS step_status, step.side_effect_level,
      step.allowed_worker_capabilities
     FROM agent_runs run
     JOIN agent_steps step ON step.run_id = run.id AND step.id = $2
     WHERE run.id = $1`,
    [task.runId, task.stepId]
  );
  const row = result.rows[0];
  const fail = (message, code) => {
    const error = new Error(message);
    error.code = code;
    throw error;
  };
  if (!row) fail("Worker Task Run/Step binding was not found", "WORKER_TASK_BINDING_NOT_FOUND");
  if (row.project_id !== task.projectId || row.worker_role !== task.roleId) fail("Worker Task Project or Role binding does not match", "WORKER_TASK_BINDING_MISMATCH");
  if (Number(row.state_version) !== Number(task.runStateVersion)) fail("Worker Task Run state version is stale", "WORKER_RUN_STATE_VERSION_MISMATCH");
  if (row.run_status !== "waiting-for-worker" || row.step_status !== "waiting-for-worker") fail("Worker Task requires an active waiting-for-worker Step", "WORKER_STEP_NOT_ACTIVE");
  if (!(row.allowed_worker_capabilities || []).includes(task.operation)) fail("Worker operation is not allowed by the Task Envelope", "WORKER_CAPABILITY_NOT_ALLOWED");
  if (task.sideEffectLevel === "draft-only" && row.side_effect_level !== "draft-only") fail("Worker side-effect level exceeds the Task Envelope", "WORKER_SIDE_EFFECT_MISMATCH");
  return {
    runId: task.runId,
    stepId: task.stepId,
    projectId: task.projectId,
    roleId: task.roleId,
    runStateVersion: Number(row.state_version),
    allowedWorkerCapabilities: row.allowed_worker_capabilities,
    stepSideEffectLevel: row.side_effect_level
  };
}

export async function assertWorkerInvocationAvailable({ runId, workerType, operation, idempotencyKey }) {
  const result = await query(
    `SELECT * FROM agent_worker_invocations
     WHERE run_id = $1 AND worker_type = $2 AND operation = $3 AND idempotency_key = $4
     ORDER BY sequence DESC LIMIT 1`,
    [runId, workerType, operation, idempotencyKey]
  );
  if (result.rowCount) {
    const error = new Error("Worker invocation idempotency key has already been used");
    error.code = "WORKER_INVOCATION_DUPLICATE";
    error.details = { invocation: mapInvocation(result.rows[0]) };
    throw error;
  }
}

export async function recordWorkerInvocation(record) {
  const result = await query(
    `INSERT INTO agent_worker_invocations (
      id, request_id, run_id, step_id, project_id, agent_id, role_id,
      worker_type, worker_version, protocol_version, operation, output_schema,
      side_effect_level, idempotency_key, status, request_hash, response_hash,
      isolation_type, duration_ms, artifact_count, observation_count,
      uncertainty_count, error_code, context_manifest_id, context_evaluation_id
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
      $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25)
    RETURNING *`,
    [
      makeId("WIN"), record.requestId, record.runId, record.stepId, record.projectId,
      record.agentId, record.roleId, record.workerType, record.workerVersion || null,
      record.protocolVersion, record.operation, record.outputSchema, record.sideEffectLevel,
      record.idempotencyKey, record.status, record.requestHash, record.responseHash || null,
      record.isolationType, record.durationMs ?? null, record.artifactCount || 0,
      record.observationCount || 0, record.uncertaintyCount || 0, record.errorCode || null,
      record.contextManifestId || null, record.contextEvaluationId || null
    ]
  );
  return mapInvocation(result.rows[0]);
}

export async function listRunWorkerInvocations(runId) {
  const result = await query("SELECT * FROM agent_worker_invocations WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapInvocation);
}
