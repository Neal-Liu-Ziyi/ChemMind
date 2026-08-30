import crypto from "node:crypto";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

const mapAdvance = (row) => ({
  id: row.id,
  sequence: Number(row.sequence),
  runId: row.run_id,
  projectId: row.project_id,
  researchMode: row.research_mode,
  protocolId: row.protocol_id,
  protocolVersion: Number(row.protocol_version),
  runStateVersionBefore: Number(row.run_state_version_before),
  runStateVersionAfter: Number(row.run_state_version_after),
  stageId: row.stage_id,
  stageIndex: row.stage_index == null ? null : Number(row.stage_index),
  action: row.action,
  reasonCode: row.reason_code,
  reason: row.reason,
  decisionHash: row.decision_hash,
  outcome: row.outcome,
  resultHash: row.result_hash,
  errorCode: row.error_code,
  createdAt: iso(row.created_at)
});

const mapCase = (row) => ({
  id: row.id,
  sequence: Number(row.sequence),
  researchMode: row.research_mode,
  protocolId: row.protocol_id,
  protocolVersion: Number(row.protocol_version),
  scenario: row.scenario,
  split: row.split,
  canonicalSnapshot: row.canonical_snapshot,
  expectedAction: row.expected_action,
  caseHash: row.case_hash,
  reason: row.reason,
  createdAt: iso(row.created_at)
});

const mapRun = (row) => ({
  id: row.id,
  sequence: Number(row.sequence),
  caseId: row.case_id,
  researchMode: row.research_mode,
  protocolId: row.protocol_id,
  protocolVersion: Number(row.protocol_version),
  split: row.split,
  action: row.action,
  decisionHash: row.decision_hash,
  gates: row.gates,
  status: row.status,
  externalCalls: row.external_calls,
  evaluationHash: row.evaluation_hash,
  createdAt: iso(row.created_at)
});

const mapSet = (row) => ({
  id: row.id,
  sequence: Number(row.sequence),
  evaluationRunIds: row.evaluation_run_ids,
  modeCoverage: row.mode_coverage,
  minCasesPerMode: Number(row.min_cases_per_mode),
  gates: row.gates,
  status: row.status,
  setHash: row.set_hash,
  reason: row.reason,
  createdAt: iso(row.created_at)
});

async function existing(table, idempotencyKey, hashColumn, expectedHash, mapper) {
  const result = await query(`SELECT * FROM ${table} WHERE idempotency_key = $1`, [idempotencyKey]);
  if (!result.rowCount) return null;
  if (result.rows[0][hashColumn] !== expectedHash) throw new Error(`${table} idempotency conflict`);
  return mapper(result.rows[0]);
}

export async function getWorkflowAdvanceEventByIdempotencyKey(idempotencyKey) {
  const result = await query(
    "SELECT * FROM agent_workflow_advance_events WHERE idempotency_key = $1",
    [idempotencyKey]
  );
  return result.rowCount ? mapAdvance(result.rows[0]) : null;
}

export async function createWorkflowAdvanceEvent(input) {
  const prior = await getWorkflowAdvanceEventByIdempotencyKey(input.idempotencyKey);
  if (prior) {
    if (prior.decisionHash !== input.decisionHash || prior.resultHash !== input.resultHash) {
      throw new Error("Workflow Advance idempotency conflict");
    }
    return { event: prior, created: false };
  }
  const result = await query(
    `INSERT INTO agent_workflow_advance_events (
      id, run_id, project_id, research_mode, protocol_id, protocol_version,
      run_state_version_before, run_state_version_after, stage_id, stage_index,
      action, reason_code, reason, decision_hash, outcome, result_hash, error_code,
      idempotency_key
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
      $14, $15, $16, $17, $18
    ) RETURNING *`,
    [
      makeId("WAE"), input.runId, input.projectId, input.researchMode,
      input.protocolId, input.protocolVersion, input.runStateVersionBefore,
      input.runStateVersionAfter, input.stageId, input.stageIndex, input.action,
      input.reasonCode, input.reason, input.decisionHash, input.outcome,
      input.resultHash, input.errorCode, input.idempotencyKey
    ]
  );
  return { event: mapAdvance(result.rows[0]), created: true };
}

export async function listRunWorkflowAdvanceEvents(runId) {
  const result = await query(
    "SELECT * FROM agent_workflow_advance_events WHERE run_id = $1 ORDER BY sequence",
    [runId]
  );
  return result.rows.map(mapAdvance);
}

export async function createResearchModeEvaluationCase(input) {
  const prior = await existing(
    "agent_research_mode_evaluation_cases",
    input.idempotencyKey,
    "case_hash",
    input.caseHash,
    mapCase
  );
  if (prior) return { case: prior, created: false };
  const canonical = await query(
    `SELECT * FROM agent_research_mode_evaluation_cases
     WHERE research_mode = $1 AND scenario = $2 AND split = $3`,
    [input.researchMode, input.scenario, input.split]
  );
  if (canonical.rowCount) {
    if (canonical.rows[0].case_hash !== input.caseHash) {
      throw new Error("Research Mode canonical Case hash conflict");
    }
    return { case: mapCase(canonical.rows[0]), created: false };
  }
  const result = await query(
    `INSERT INTO agent_research_mode_evaluation_cases (
      id, research_mode, protocol_id, protocol_version, scenario, split,
      canonical_snapshot, expected_action, case_hash, reason,
      researcher_confirmed, created_by, idempotency_key
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, TRUE,
      'researcher', $11
    ) ON CONFLICT (research_mode, scenario, split) DO NOTHING
    RETURNING *`,
    [
      input.id, input.researchMode, input.protocolId, input.protocolVersion,
      input.scenario, input.split, JSON.stringify(input.canonicalSnapshot),
      input.expectedAction, input.caseHash, input.reason, input.idempotencyKey
    ]
  );
  if (result.rowCount) return { case: mapCase(result.rows[0]), created: true };
  const concurrent = await query(
    `SELECT * FROM agent_research_mode_evaluation_cases
     WHERE research_mode = $1 AND scenario = $2 AND split = $3`,
    [input.researchMode, input.scenario, input.split]
  );
  if (!concurrent.rowCount || concurrent.rows[0].case_hash !== input.caseHash) {
    throw new Error("Research Mode canonical Case concurrent conflict");
  }
  return { case: mapCase(concurrent.rows[0]), created: false };
}

export async function getResearchModeEvaluationCase(caseId) {
  const result = await query("SELECT * FROM agent_research_mode_evaluation_cases WHERE id = $1", [caseId]);
  if (!result.rowCount) throw new Error("Research Mode Evaluation Case not found");
  return mapCase(result.rows[0]);
}

export async function createResearchModeEvaluationRun(input) {
  const prior = await existing(
    "agent_research_mode_evaluation_runs",
    input.idempotencyKey,
    "evaluation_hash",
    input.evaluationHash,
    mapRun
  );
  if (prior) return { run: prior, created: false };
  const result = await query(
    `INSERT INTO agent_research_mode_evaluation_runs (
      id, case_id, research_mode, protocol_id, protocol_version, split, action,
      decision_hash, gates, status, external_calls, evaluation_hash,
      idempotency_key
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11::jsonb, $12, $13
    ) RETURNING *`,
    [
      makeId("RMER"), input.caseId, input.researchMode, input.protocolId,
      input.protocolVersion, input.split, input.action, input.decisionHash,
      JSON.stringify(input.gates), input.status, JSON.stringify(input.externalCalls),
      input.evaluationHash, input.idempotencyKey
    ]
  );
  return { run: mapRun(result.rows[0]), created: true };
}

export async function getResearchModeEvaluationRun(runId) {
  const result = await query("SELECT * FROM agent_research_mode_evaluation_runs WHERE id = $1", [runId]);
  if (!result.rowCount) throw new Error("Research Mode Evaluation Run not found");
  return mapRun(result.rows[0]);
}

export async function createResearchModeEvaluationSet(input) {
  const prior = await existing(
    "agent_research_mode_evaluation_sets",
    input.idempotencyKey,
    "set_hash",
    input.setHash,
    mapSet
  );
  if (prior) return { set: prior, created: false };
  const result = await query(
    `INSERT INTO agent_research_mode_evaluation_sets (
      id, evaluation_run_ids, mode_coverage, min_cases_per_mode, gates,
      status, set_hash, reason, researcher_confirmed, created_by,
      idempotency_key
    ) VALUES (
      $1, $2::jsonb, $3::jsonb, $4, $5::jsonb, $6, $7, $8, TRUE,
      'researcher', $9
    ) RETURNING *`,
    [
      makeId("RMES"), JSON.stringify(input.evaluationRunIds),
      JSON.stringify(input.modeCoverage), input.minCasesPerMode,
      JSON.stringify(input.gates), input.status, input.setHash, input.reason,
      input.idempotencyKey
    ]
  );
  return { set: mapSet(result.rows[0]), created: true };
}

export async function listResearchModeEvaluationAudit() {
  const [cases, runs, sets] = await Promise.all([
    query("SELECT * FROM agent_research_mode_evaluation_cases ORDER BY sequence"),
    query("SELECT * FROM agent_research_mode_evaluation_runs ORDER BY sequence"),
    query("SELECT * FROM agent_research_mode_evaluation_sets ORDER BY sequence")
  ]);
  return {
    cases: cases.rows.map(mapCase),
    runs: runs.rows.map(mapRun),
    sets: sets.rows.map(mapSet)
  };
}
