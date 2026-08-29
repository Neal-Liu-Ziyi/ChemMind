import crypto from "node:crypto";
import { query, withTransaction } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function mapCase(row) {
  return { id: row.id, sequence: Number(row.sequence), runId: row.run_id, projectId: row.project_id, profileId: row.profile_id, profileVersion: Number(row.profile_version), compressionRecordId: row.compression_record_id, benchmarkKey: row.benchmark_key, caseVersion: row.case_version, evaluatorVersion: row.evaluator_version, name: row.name, split: row.split, profileContentHash: row.profile_content_hash, compressionRecordHash: row.compression_record_hash, contextManifestHash: row.context_manifest_hash, expectedRequiredIds: row.expected_required_ids, expectedSourceRefs: row.expected_source_refs, numericUnitFacts: row.numeric_unit_facts, negativeEvidence: row.negative_evidence, requiredCredentialRefs: row.required_credential_refs, requiredScopes: row.required_scopes, loginRequired: row.login_required, guardrailTerms: row.guardrail_terms, outcomeEvidenceRefs: row.outcome_evidence_refs, allowedCompressedScalarValues: row.allowed_compressed_scalar_values, baselineOutcome: row.baseline_outcome, compressedOutcome: row.compressed_outcome, thresholds: row.thresholds, definitionHash: row.definition_hash, reason: row.reason, status: row.status, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

function mapRun(row) {
  return { id: row.id, sequence: Number(row.sequence), caseId: row.case_id, runId: row.run_id, projectId: row.project_id, profileId: row.profile_id, profileVersion: Number(row.profile_version), compressionRecordId: row.compression_record_id, evaluatorVersion: row.evaluator_version, executionMode: row.execution_mode, status: row.status, metrics: row.metrics, gates: row.gates, findings: row.findings, externalCalls: row.external_calls, evaluationHash: row.evaluation_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

function mapSet(row) {
  return { id: row.id, sequence: Number(row.sequence), profileId: row.profile_id, profileVersion: Number(row.profile_version), evaluatorVersion: row.evaluator_version, executionMode: row.execution_mode, sourceRunIds: row.source_run_ids, caseIds: row.case_ids, evaluationIds: row.evaluation_ids, compressionRecordIds: row.compression_record_ids, thresholdPolicy: row.threshold_policy, metrics: row.metrics, gates: row.gates, externalCalls: row.external_calls, status: row.status, setHash: row.set_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

function mapDecision(row) {
  return { id: row.id, sequence: Number(row.sequence), profileId: row.profile_id, profileVersion: Number(row.profile_version), evaluationSetId: row.evaluation_set_id, driftEvaluationId: row.drift_evaluation_id || null, driftHash: row.drift_hash || null, decision: row.decision, profileContentHash: row.profile_content_hash, setHash: row.set_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

export async function getCompressionEvaluationCase(caseId) {
  const result = await query("SELECT * FROM agent_compression_evaluation_cases WHERE id = $1", [caseId]);
  if (!result.rowCount) throw new Error("Compression Evaluation Case not found");
  return mapCase(result.rows[0]);
}

export async function listRunCompressionEvaluationCases(runId) {
  const result = await query("SELECT * FROM agent_compression_evaluation_cases WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapCase);
}

export async function createCompressionEvaluationCaseRecord(input) {
  const existing = await query("SELECT * FROM agent_compression_evaluation_cases WHERE idempotency_key = $1", [input.idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].definition_hash !== input.definitionHash || existing.rows[0].run_id !== input.runId) throw new Error("Compression Evaluation Case idempotency conflict");
    return { case: mapCase(existing.rows[0]), created: false };
  }
  const result = await query(
    `INSERT INTO agent_compression_evaluation_cases (
      id, run_id, project_id, profile_id, profile_version, compression_record_id,
      benchmark_key, case_version, evaluator_version, name, split, profile_content_hash,
      compression_record_hash, context_manifest_hash, expected_required_ids,
      expected_source_refs, numeric_unit_facts, negative_evidence,
      required_credential_refs, required_scopes, login_required, guardrail_terms,
      outcome_evidence_refs, allowed_compressed_scalar_values, baseline_outcome, compressed_outcome,
      thresholds, definition_hash, reason, status, researcher_confirmed,
      created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
      $15::jsonb, $16::jsonb, $17::jsonb, $18::jsonb, $19::jsonb, $20::jsonb,
      $21, $22::jsonb, $23::jsonb, $24::jsonb, $25::jsonb, $26::jsonb,
      $27::jsonb, $28, $29, 'active', TRUE, $30, $31)
    RETURNING *`,
    [makeId("CPC"), input.runId, input.projectId, input.profileId,
      input.profileVersion, input.compressionRecordId, input.benchmarkKey, input.caseVersion,
      input.evaluatorVersion, input.name, input.split, input.profileContentHash,
      input.compressionRecordHash, input.contextManifestHash,
      JSON.stringify(input.expectedRequiredIds), JSON.stringify(input.expectedSourceRefs),
      JSON.stringify(input.numericUnitFacts), JSON.stringify(input.negativeEvidence),
      JSON.stringify(input.requiredCredentialRefs), JSON.stringify(input.requiredScopes),
      input.loginRequired, JSON.stringify(input.guardrailTerms), JSON.stringify(input.outcomeEvidenceRefs),
      JSON.stringify(input.allowedCompressedScalarValues), JSON.stringify(input.baselineOutcome),
      JSON.stringify(input.compressedOutcome), JSON.stringify(input.thresholds),
      input.definitionHash, input.reason, input.createdBy || "researcher", input.idempotencyKey]
  );
  return { case: mapCase(result.rows[0]), created: true };
}

export async function getCompressionEvaluationRunByIdempotencyKey(idempotencyKey) {
  if (!idempotencyKey) return null;
  const result = await query("SELECT * FROM agent_compression_evaluation_runs WHERE idempotency_key = $1", [idempotencyKey]);
  return result.rowCount ? mapRun(result.rows[0]) : null;
}

export async function getCompressionEvaluationRun(evaluationRunId) {
  const result = await query("SELECT * FROM agent_compression_evaluation_runs WHERE id = $1", [evaluationRunId]);
  if (!result.rowCount) throw new Error("Compression Evaluation Run not found");
  return mapRun(result.rows[0]);
}

export async function listRunCompressionEvaluationRuns(runId) {
  const result = await query("SELECT * FROM agent_compression_evaluation_runs WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapRun);
}

export async function createCompressionEvaluationRunRecord(input) {
  const existing = await getCompressionEvaluationRunByIdempotencyKey(input.idempotencyKey);
  if (existing) {
    if (existing.caseId !== input.caseId || existing.evaluationHash !== input.evaluationHash) throw new Error("Compression Evaluation Run idempotency conflict");
    return { run: existing, created: false };
  }
  const result = await query(
    `INSERT INTO agent_compression_evaluation_runs (
      id, case_id, run_id, project_id, profile_id, profile_version,
      compression_record_id, evaluator_version, execution_mode, status,
      metrics, gates, findings, external_calls, evaluation_hash, reason,
      researcher_confirmed, created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'replay-only', $9,
      $10::jsonb, $11::jsonb, $12::jsonb, $13::jsonb, $14, $15, TRUE,
      $16, $17) RETURNING *`,
    [makeId("CPRUN"), input.caseId, input.runId, input.projectId, input.profileId,
      input.profileVersion, input.compressionRecordId, input.evaluatorVersion,
      input.status, JSON.stringify(input.metrics), JSON.stringify(input.gates),
      JSON.stringify(input.findings), JSON.stringify(input.externalCalls),
      input.evaluationHash, input.reason, input.createdBy || "researcher",
      input.idempotencyKey]
  );
  return { run: mapRun(result.rows[0]), created: true };
}

export async function getCompressionEvaluationSet(setId) {
  const result = await query("SELECT * FROM agent_compression_evaluation_sets WHERE id = $1", [setId]);
  if (!result.rowCount) throw new Error("Compression Evaluation Set not found");
  return mapSet(result.rows[0]);
}

export async function getCompressionEvaluationSetByIdempotencyKey(idempotencyKey) {
  if (!idempotencyKey) return null;
  const result = await query("SELECT * FROM agent_compression_evaluation_sets WHERE idempotency_key = $1", [idempotencyKey]);
  return result.rowCount ? mapSet(result.rows[0]) : null;
}

export async function listCompressionEvaluationSets() {
  const result = await query("SELECT * FROM agent_compression_evaluation_sets ORDER BY sequence DESC");
  return result.rows.map(mapSet);
}

export async function listRunCompressionEvaluationSets(runId) {
  const result = await query("SELECT * FROM agent_compression_evaluation_sets WHERE source_run_ids @> $1::jsonb ORDER BY sequence", [JSON.stringify([runId])]);
  return result.rows.map(mapSet);
}

export async function createCompressionEvaluationSetRecord(input) {
  const existing = await getCompressionEvaluationSetByIdempotencyKey(input.idempotencyKey);
  if (existing) {
    if (existing.profileId !== input.profileId || existing.profileVersion !== input.profileVersion || existing.setHash !== input.setHash) throw new Error("Compression Evaluation Set idempotency conflict");
    return { set: existing, created: false };
  }
  const result = await query(
    `INSERT INTO agent_compression_evaluation_sets (
      id, profile_id, profile_version, evaluator_version, execution_mode,
      source_run_ids, case_ids, evaluation_ids, compression_record_ids,
      threshold_policy, metrics, gates, external_calls, status, set_hash,
      reason, researcher_confirmed, created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, 'replay-only', $5::jsonb, $6::jsonb, $7::jsonb,
      $8::jsonb, $9::jsonb, $10::jsonb, $11::jsonb, $12::jsonb, $13,
      $14, $15, TRUE, $16, $17) RETURNING *`,
    [makeId("CPSET"), input.profileId, input.profileVersion, input.evaluatorVersion,
      JSON.stringify(input.sourceRunIds), JSON.stringify(input.caseIds),
      JSON.stringify(input.evaluationIds), JSON.stringify(input.compressionRecordIds),
      JSON.stringify(input.thresholdPolicy), JSON.stringify(input.metrics),
      JSON.stringify(input.gates), JSON.stringify(input.externalCalls), input.status,
      input.setHash, input.reason, input.createdBy || "researcher", input.idempotencyKey]
  );
  return { set: mapSet(result.rows[0]), created: true };
}

export async function getCompressionProfileDecision(profileId, profileVersion) {
  const result = await query("SELECT * FROM agent_compression_profile_decisions WHERE profile_id = $1 AND profile_version = $2", [profileId, profileVersion]);
  return result.rowCount ? mapDecision(result.rows[0]) : null;
}

export async function listCompressionProfileDecisions() {
  const result = await query("SELECT * FROM agent_compression_profile_decisions ORDER BY sequence DESC");
  return result.rows.map(mapDecision);
}

export async function createCompressionProfileDecisionRecord(input) {
  let stored;
  await withTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`${input.profileId}:${input.profileVersion}`]);
    const existing = await client.query("SELECT * FROM agent_compression_profile_decisions WHERE profile_id = $1 AND profile_version = $2", [input.profileId, input.profileVersion]);
    if (existing.rowCount) {
      const decision = mapDecision(existing.rows[0]);
      if (decision.idempotencyKey === input.idempotencyKey && decision.decision === input.decision && decision.evaluationSetId === input.evaluationSetId) {
        stored = { decision, created: false };
        return;
      }
      throw new Error("Compression Profile version already has a terminal decision");
    }
    const result = await client.query(
      `INSERT INTO agent_compression_profile_decisions (
        id, profile_id, profile_version, evaluation_set_id, drift_evaluation_id,
        drift_hash, decision, profile_content_hash, set_hash, reason,
        researcher_confirmed, created_by, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE, $11, $12)
      RETURNING *`,
      [makeId("CPDEC"), input.profileId, input.profileVersion, input.evaluationSetId,
        input.driftEvaluationId || null, input.driftHash || null, input.decision,
        input.profileContentHash, input.setHash, input.reason,
        input.createdBy || "researcher", input.idempotencyKey]
    );
    stored = { decision: mapDecision(result.rows[0]), created: true };
  });
  return stored;
}
