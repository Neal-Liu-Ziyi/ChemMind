import crypto from "node:crypto";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value ? new Date(value).toISOString() : null;

function mapCase(row) {
  return {
    caseId: row.case_id,
    version: Number(row.version),
    projectId: row.project_id,
    sourceRunId: row.source_run_id,
    name: row.name,
    status: row.status,
    definition: row.definition,
    researcherConfirmed: row.researcher_confirmed,
    idempotencyKey: row.idempotency_key,
    createdBy: row.created_by,
    createdAt: iso(row.created_at)
  };
}

function mapEvaluationRun(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    projectId: row.project_id,
    caseId: row.case_id,
    caseVersion: Number(row.case_version),
    sourceRunId: row.source_run_id,
    evaluatorVersion: row.evaluator_version,
    status: row.status,
    deterministic: row.deterministic_metrics,
    model: row.model_metrics,
    comparison: row.comparison,
    gates: row.gates,
    createdAt: iso(row.created_at)
  };
}

export async function createRetrievalEvaluationCase(projectId, input) {
  const caseId = makeId("EVC");
  const definition = {
    query: input.query,
    expectedSourceSpanIds: input.expectedSourceSpanIds,
    requiredTerms: input.requiredTerms,
    expectedUnknownTerms: input.expectedUnknownTerms,
    forbiddenTerms: input.forbiddenTerms,
    maxTotalTokens: input.maxTotalTokens
  };
  const inserted = await query(
    `INSERT INTO retrieval_evaluation_cases (
      case_id, version, project_id, source_run_id, name, status,
      definition, researcher_confirmed, idempotency_key
    ) VALUES ($1, 1, $2, $3, $4, 'active', $5::jsonb, TRUE, $6)
    ON CONFLICT (project_id, idempotency_key) DO NOTHING
    RETURNING *`,
    [caseId, projectId, input.sourceRunId, input.name, JSON.stringify(definition), input.idempotencyKey]
  );
  if (inserted.rowCount) return { case: mapCase(inserted.rows[0]), created: true };
  const existing = await query(
    "SELECT * FROM retrieval_evaluation_cases WHERE project_id = $1 AND idempotency_key = $2",
    [projectId, input.idempotencyKey]
  );
  return { case: mapCase(existing.rows[0]), created: false };
}

export async function getRetrievalEvaluationCase(caseId) {
  const result = await query(
    "SELECT * FROM retrieval_evaluation_cases WHERE case_id = $1 ORDER BY version DESC LIMIT 1",
    [caseId]
  );
  if (!result.rowCount) throw new Error("Retrieval Evaluation Case not found");
  return mapCase(result.rows[0]);
}

export async function recordRetrievalEvaluationRun({ projectId, evaluationCase, sourceRunId, evaluation }) {
  const result = await query(
    `INSERT INTO retrieval_evaluation_runs (
      id, project_id, case_id, case_version, source_run_id, evaluator_version,
      status, deterministic_metrics, model_metrics, comparison, gates
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, $11::jsonb)
    RETURNING *`,
    [
      makeId("EVR"), projectId, evaluationCase.caseId, evaluationCase.version,
      sourceRunId, evaluation.evaluatorVersion, evaluation.status,
      JSON.stringify(evaluation.deterministic), JSON.stringify(evaluation.model),
      JSON.stringify(evaluation.comparison), JSON.stringify(evaluation.gates)
    ]
  );
  return mapEvaluationRun(result.rows[0]);
}

export async function listProjectRetrievalEvaluations(projectId) {
  const [cases, runs] = await Promise.all([
    query("SELECT * FROM retrieval_evaluation_cases WHERE project_id = $1 ORDER BY created_at DESC, case_id", [projectId]),
    query("SELECT * FROM retrieval_evaluation_runs WHERE project_id = $1 ORDER BY sequence DESC", [projectId])
  ]);
  return {
    cases: cases.rows.map(mapCase),
    runs: runs.rows.map(mapEvaluationRun)
  };
}

export async function listEligibleRetrievalEvaluationRuns(projectId) {
  const result = await query(
    `SELECT run.id, run.status, run.created_at, run.model_ref,
      artifact.id AS artifact_id, version.content,
      call.id AS model_call_id, call.input_tokens, call.output_tokens
     FROM agent_runs run
     JOIN agent_artifacts artifact
       ON artifact.run_id = run.id AND artifact.artifact_type = 'finding'
     JOIN agent_artifact_versions version
       ON version.artifact_id = artifact.id AND version.version = artifact.current_version
     JOIN LATERAL (
       SELECT * FROM agent_model_calls model_call
       WHERE model_call.run_id = run.id AND model_call.status = 'completed'
       ORDER BY model_call.sequence DESC LIMIT 1
     ) call ON TRUE
     WHERE run.project_id = $1
       AND version.content->>'findingType' = 'literature-retrieval'
       AND jsonb_typeof(version.content->'modelFinding') = 'object'
     ORDER BY run.created_at DESC, run.id`,
    [projectId]
  );
  return result.rows.map((row) => ({
    runId: row.id,
    runStatus: row.status,
    createdAt: iso(row.created_at),
    model: row.model_ref,
    findingArtifactId: row.artifact_id,
    query: row.content.query,
    sourceSpanIds: (row.content.sourceSpans || []).map(sourceSpanId),
    modelClaimCount: row.content.modelFinding?.claims?.length || 0,
    modelCallId: row.model_call_id,
    totalTokens: Number(row.input_tokens || 0) + Number(row.output_tokens || 0)
  }));
}

function sourceSpanId(value) {
  return value?.sourceSpanId || `${value?.documentId}:p${value?.pageNumber}`;
}
