import crypto from "node:crypto";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function mapCase(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    projectId: row.project_id,
    caseVersion: row.case_version,
    evaluatorVersion: row.evaluator_version,
    name: row.name,
    split: row.split,
    baselineContextManifestId: row.baseline_context_manifest_id,
    evaluatedContextManifestId: row.evaluated_context_manifest_id,
    checkpointId: row.checkpoint_id,
    baselineContextHash: row.baseline_context_hash,
    evaluatedContextHash: row.evaluated_context_hash,
    checkpointHash: row.checkpoint_hash,
    expectedRequiredIds: row.expected_required_ids,
    expectedSourceRefs: row.expected_source_refs,
    allowedContextIds: row.allowed_context_ids,
    allowedSourceRefs: row.allowed_source_refs,
    expectedFoldIds: row.expected_fold_ids,
    thresholds: row.thresholds,
    requireMaskingEvidence: row.require_masking_evidence,
    definitionHash: row.definition_hash,
    reason: row.reason,
    status: row.status,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

function mapRun(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    caseId: row.case_id,
    runId: row.run_id,
    projectId: row.project_id,
    evaluatorVersion: row.evaluator_version,
    executionMode: row.execution_mode,
    status: row.status,
    metrics: row.metrics,
    gates: row.gates,
    findings: row.findings,
    externalCalls: row.external_calls,
    evaluationHash: row.evaluation_hash,
    reason: row.reason,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

export async function getContextProcessEvaluationCase(caseId) {
  const result = await query("SELECT * FROM agent_context_process_evaluation_cases WHERE id = $1", [caseId]);
  if (!result.rowCount) throw new Error("Context Process Evaluation Case not found");
  return mapCase(result.rows[0]);
}

export async function listRunContextProcessEvaluationCases(runId) {
  const result = await query("SELECT * FROM agent_context_process_evaluation_cases WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapCase);
}

export async function createContextProcessEvaluationCaseRecord(input) {
  const existing = await query("SELECT * FROM agent_context_process_evaluation_cases WHERE idempotency_key = $1", [input.idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].run_id !== input.runId || existing.rows[0].definition_hash !== input.definitionHash) throw new Error("Context Process Evaluation Case idempotency conflict");
    return { case: mapCase(existing.rows[0]), created: false };
  }
  const result = await query(
    `INSERT INTO agent_context_process_evaluation_cases (
      id, run_id, project_id, case_version, evaluator_version, name, split,
      baseline_context_manifest_id, evaluated_context_manifest_id, checkpoint_id,
      baseline_context_hash, evaluated_context_hash, checkpoint_hash,
      expected_required_ids, expected_source_refs, allowed_context_ids,
      allowed_source_refs, expected_fold_ids, thresholds, require_masking_evidence,
      definition_hash, reason, status, researcher_confirmed, created_by,
      idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, 'held-out', $7, $8, $9, $10, $11,
      $12, $13::jsonb, $14::jsonb, $15::jsonb, $16::jsonb, $17::jsonb,
      $18::jsonb, $19, $20, $21, 'active', TRUE, $22, $23)
    RETURNING *`,
    [makeId("CPEC"), input.runId, input.projectId, input.caseVersion, input.evaluatorVersion,
      input.name, input.baselineContextManifestId, input.evaluatedContextManifestId,
      input.checkpointId, input.baselineContextHash, input.evaluatedContextHash,
      input.checkpointHash, JSON.stringify(input.expectedRequiredIds),
      JSON.stringify(input.expectedSourceRefs), JSON.stringify(input.allowedContextIds),
      JSON.stringify(input.allowedSourceRefs), JSON.stringify(input.expectedFoldIds),
      JSON.stringify(input.thresholds), input.requireMaskingEvidence, input.definitionHash,
      input.reason, input.createdBy || "researcher", input.idempotencyKey]
  );
  return { case: mapCase(result.rows[0]), created: true };
}

export async function getContextProcessEvaluationRunByIdempotencyKey(idempotencyKey) {
  if (!idempotencyKey) return null;
  const result = await query("SELECT * FROM agent_context_process_evaluation_runs WHERE idempotency_key = $1", [idempotencyKey]);
  return result.rowCount ? mapRun(result.rows[0]) : null;
}

export async function listRunContextProcessEvaluationRuns(runId) {
  const result = await query("SELECT * FROM agent_context_process_evaluation_runs WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapRun);
}

export async function createContextProcessEvaluationRunRecord(input) {
  const existing = await getContextProcessEvaluationRunByIdempotencyKey(input.idempotencyKey);
  if (existing) {
    if (existing.caseId !== input.caseId || existing.runId !== input.runId || existing.evaluationHash !== input.evaluationHash) throw new Error("Context Process Evaluation Run idempotency conflict");
    return { run: existing, created: false };
  }
  const result = await query(
    `INSERT INTO agent_context_process_evaluation_runs (
      id, case_id, run_id, project_id, evaluator_version, execution_mode,
      status, metrics, gates, findings, external_calls, evaluation_hash,
      reason, researcher_confirmed, created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, 'replay-only', $6, $7::jsonb, $8::jsonb,
      $9::jsonb, $10::jsonb, $11, $12, TRUE, $13, $14)
    RETURNING *`,
    [makeId("CPER"), input.caseId, input.runId, input.projectId,
      input.evaluatorVersion, input.status, JSON.stringify(input.metrics),
      JSON.stringify(input.gates), JSON.stringify(input.findings),
      JSON.stringify(input.externalCalls), input.evaluationHash, input.reason,
      input.createdBy || "researcher", input.idempotencyKey]
  );
  return { run: mapRun(result.rows[0]), created: true };
}
