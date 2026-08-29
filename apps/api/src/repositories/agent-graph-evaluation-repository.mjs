import crypto from "node:crypto";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function mapCase(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    projectId: row.project_id,
    sourceRunId: row.source_run_id,
    agentId: row.agent_id,
    roleId: row.role_id,
    informationCutoff: iso(row.information_cutoff),
    name: row.name,
    split: row.split,
    queryText: row.query_text,
    queryHash: row.query_hash,
    graphQueryAuditId: row.graph_query_audit_id,
    expectedNodeIds: row.expected_node_ids,
    expectedSourceRefs: row.expected_source_refs,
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
    graphQueryAuditId: row.graph_query_audit_id,
    evaluatorVersion: row.evaluator_version,
    status: row.status,
    metrics: row.metrics,
    gates: row.gates,
    returnedNodeIds: row.returned_node_ids,
    returnedSourceRefs: row.returned_source_refs,
    unauthorizedLeakCount: Number(row.unauthorized_leak_count),
    evaluationHash: row.evaluation_hash,
    reason: row.reason,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

export async function getAgentGraphEvaluationCase(caseId) {
  const result = await query("SELECT * FROM agent_graph_evaluation_cases WHERE id = $1", [caseId]);
  if (!result.rowCount) throw new Error("Graph Evaluation Case not found");
  return mapCase(result.rows[0]);
}

export async function listRunAgentGraphEvaluationCases(runId) {
  const result = await query("SELECT * FROM agent_graph_evaluation_cases WHERE source_run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapCase);
}

export async function createAgentGraphEvaluationCase({ projectId, sourceRunId, agentId, roleId, informationCutoff, name, split, queryText, queryHash, graphQueryAuditId, expectedNodeIds, expectedSourceRefs, reason, createdBy = "researcher", idempotencyKey }) {
  const existing = await query("SELECT * FROM agent_graph_evaluation_cases WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].query_hash !== queryHash || existing.rows[0].source_run_id !== sourceRunId || existing.rows[0].graph_query_audit_id !== graphQueryAuditId) throw new Error("Graph Evaluation Case idempotency key was used with different input");
    return { case: mapCase(existing.rows[0]), created: false };
  }
  const result = await query(
    `INSERT INTO agent_graph_evaluation_cases (
      id, project_id, source_run_id, agent_id, role_id, information_cutoff,
      name, split, query_text, query_hash, graph_query_audit_id,
      expected_node_ids, expected_source_refs, reason, status,
      researcher_confirmed, created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
      $12::jsonb, $13::jsonb, $14, 'active', TRUE, $15, $16)
    RETURNING *`,
    [makeId("GEC"), projectId, sourceRunId, agentId, roleId, informationCutoff,
      name, split, queryText, queryHash, graphQueryAuditId,
      JSON.stringify(expectedNodeIds), JSON.stringify(expectedSourceRefs), reason, createdBy, idempotencyKey]
  );
  return { case: mapCase(result.rows[0]), created: true };
}

export async function getAgentGraphEvaluationRunByIdempotencyKey(idempotencyKey) {
  if (!idempotencyKey) return null;
  const result = await query("SELECT * FROM agent_graph_evaluation_runs WHERE idempotency_key = $1", [idempotencyKey]);
  return result.rowCount ? mapRun(result.rows[0]) : null;
}

export async function listRunAgentGraphEvaluationRuns(runId) {
  const result = await query("SELECT * FROM agent_graph_evaluation_runs WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapRun);
}

export async function createAgentGraphEvaluationRun({ caseId, runId, projectId, graphQueryAuditId, evaluatorVersion, status, metrics, gates, returnedNodeIds, returnedSourceRefs, unauthorizedLeakCount, evaluationHash, reason, createdBy = "researcher", idempotencyKey }) {
  const existing = await getAgentGraphEvaluationRunByIdempotencyKey(idempotencyKey);
  if (existing) {
    if (existing.caseId !== caseId || existing.runId !== runId || existing.evaluationHash !== evaluationHash) throw new Error("Graph Evaluation Run idempotency key was used with different input");
    return { run: existing, created: false };
  }
  const result = await query(
    `INSERT INTO agent_graph_evaluation_runs (
      id, case_id, run_id, project_id, graph_query_audit_id,
      evaluator_version, status, metrics, gates, returned_node_ids,
      returned_source_refs, unauthorized_leak_count, evaluation_hash,
      reason, researcher_confirmed, created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb,
      $11::jsonb, $12, $13, $14, TRUE, $15, $16)
    RETURNING *`,
    [makeId("GER"), caseId, runId, projectId, graphQueryAuditId, evaluatorVersion,
      status, JSON.stringify(metrics), JSON.stringify(gates), JSON.stringify(returnedNodeIds),
      JSON.stringify(returnedSourceRefs), unauthorizedLeakCount, evaluationHash, reason, createdBy, idempotencyKey]
  );
  return { run: mapRun(result.rows[0]), created: true };
}
