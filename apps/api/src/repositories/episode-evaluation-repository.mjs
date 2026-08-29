import crypto from "node:crypto";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function mapCase(row) {
  return { id: row.id, sequence: Number(row.sequence), projectId: row.project_id, programId: row.program_id, caseVersion: row.case_version, evaluatorVersion: row.evaluator_version, name: row.name, episodePackageIds: row.episode_package_ids, runIds: row.run_ids, harnessEpisodeMap: row.harness_episode_map, fixedFactors: { taskHash: row.task_hash, modelHash: row.model_hash, initialDataHash: row.initial_data_hash, environmentHash: row.environment_hash, evaluatorHash: row.evaluator_hash }, definitionHash: row.definition_hash, reason: row.reason, status: row.status, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

function mapRun(row) {
  return { id: row.id, sequence: Number(row.sequence), caseId: row.case_id, projectId: row.project_id, evaluatorVersion: row.evaluator_version, executionMode: row.execution_mode, status: row.status, fixedFactors: row.fixed_factors, episodePackageIds: row.episode_package_ids, runIds: row.run_ids, levelResults: row.level_results, comparisons: row.comparisons, gates: row.gates, externalCalls: row.external_calls, evaluationHash: row.evaluation_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

function mapSet(row) {
  return { id: row.id, sequence: Number(row.sequence), projectId: row.project_id, evaluatorVersion: row.evaluator_version, executionMode: row.execution_mode, caseIds: row.case_ids, evaluationIds: row.evaluation_ids, evaluationHashes: row.evaluation_hashes, minCases: Number(row.min_cases), meanComparisons: row.mean_comparisons, gates: row.gates, externalCalls: row.external_calls, status: row.status, setHash: row.set_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

export async function getEpisodeEvaluationCase(caseId) {
  const result = await query("SELECT * FROM agent_episode_evaluation_cases WHERE id = $1", [caseId]);
  if (!result.rowCount) throw new Error("Episode Evaluation Case not found");
  return mapCase(result.rows[0]);
}

export async function listProjectEpisodeEvaluationCases(projectId) {
  const result = await query("SELECT * FROM agent_episode_evaluation_cases WHERE project_id = $1 ORDER BY sequence DESC", [projectId]);
  return result.rows.map(mapCase);
}

export async function createEpisodeEvaluationCaseRecord(input) {
  const existing = await query("SELECT * FROM agent_episode_evaluation_cases WHERE idempotency_key = $1", [input.idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].project_id !== input.projectId || existing.rows[0].definition_hash !== input.definitionHash) throw new Error("Episode Evaluation Case idempotency conflict");
    return { case: mapCase(existing.rows[0]), created: false };
  }
  const result = await query(
    `INSERT INTO agent_episode_evaluation_cases (
      id, project_id, program_id, case_version, evaluator_version, name,
      episode_package_ids, run_ids, harness_episode_map, task_hash, model_hash,
      initial_data_hash, environment_hash, evaluator_hash, definition_hash,
      reason, status, researcher_confirmed, created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb,
      $10, $11, $12, $13, $14, $15, $16, 'active', TRUE, 'researcher', $17)
    RETURNING *`,
    [makeId("HEC"), input.projectId, input.programId, input.caseVersion,
      input.evaluatorVersion, input.name, JSON.stringify(input.episodePackageIds),
      JSON.stringify(input.runIds), JSON.stringify(input.harnessEpisodeMap),
      input.fixedFactors.taskHash, input.fixedFactors.modelHash,
      input.fixedFactors.initialDataHash, input.fixedFactors.environmentHash,
      input.fixedFactors.evaluatorHash, input.definitionHash, input.reason,
      input.idempotencyKey]
  );
  return { case: mapCase(result.rows[0]), created: true };
}

export async function getEpisodeEvaluationRunByIdempotencyKey(idempotencyKey) {
  if (!idempotencyKey) return null;
  const result = await query("SELECT * FROM agent_episode_evaluation_runs WHERE idempotency_key = $1", [idempotencyKey]);
  return result.rowCount ? mapRun(result.rows[0]) : null;
}

export async function listProjectEpisodeEvaluationRuns(projectId) {
  const result = await query("SELECT * FROM agent_episode_evaluation_runs WHERE project_id = $1 ORDER BY sequence DESC", [projectId]);
  return result.rows.map(mapRun);
}

export async function createEpisodeEvaluationRunRecord(input) {
  const existing = await getEpisodeEvaluationRunByIdempotencyKey(input.idempotencyKey);
  if (existing) {
    if (existing.caseId !== input.caseId || existing.evaluationHash !== input.evaluationHash) throw new Error("Episode Evaluation Run idempotency conflict");
    return { run: existing, created: false };
  }
  const result = await query(
    `INSERT INTO agent_episode_evaluation_runs (
      id, case_id, project_id, evaluator_version, execution_mode, status,
      fixed_factors, episode_package_ids, run_ids, level_results,
      comparisons, gates, external_calls, evaluation_hash, reason,
      researcher_confirmed, created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, 'replay-only', $5, $6::jsonb, $7::jsonb,
      $8::jsonb, $9::jsonb, $10::jsonb, $11::jsonb, $12::jsonb, $13,
      $14, TRUE, 'researcher', $15) RETURNING *`,
    [makeId("HER"), input.caseId, input.projectId, input.evaluatorVersion,
      input.status, JSON.stringify(input.fixedFactors),
      JSON.stringify(input.episodePackageIds), JSON.stringify(input.runIds),
      JSON.stringify(input.levelResults), JSON.stringify(input.comparisons),
      JSON.stringify(input.gates), JSON.stringify(input.externalCalls),
      input.evaluationHash, input.reason, input.idempotencyKey]
  );
  return { run: mapRun(result.rows[0]), created: true };
}

export async function getEpisodeEvaluationSetByIdempotencyKey(idempotencyKey) {
  if (!idempotencyKey) return null;
  const result = await query("SELECT * FROM agent_episode_evaluation_sets WHERE idempotency_key = $1", [idempotencyKey]);
  return result.rowCount ? mapSet(result.rows[0]) : null;
}

export async function listProjectEpisodeEvaluationSets(projectId) {
  const result = await query("SELECT * FROM agent_episode_evaluation_sets WHERE project_id = $1 ORDER BY sequence DESC", [projectId]);
  return result.rows.map(mapSet);
}

export async function createEpisodeEvaluationSetRecord(input) {
  const existing = await getEpisodeEvaluationSetByIdempotencyKey(input.idempotencyKey);
  if (existing) {
    if (existing.projectId !== input.projectId || existing.setHash !== input.setHash) throw new Error("Episode Evaluation Set idempotency conflict");
    return { set: existing, created: false };
  }
  const result = await query(
    `INSERT INTO agent_episode_evaluation_sets (
      id, project_id, evaluator_version, execution_mode, case_ids,
      evaluation_ids, evaluation_hashes, min_cases, mean_comparisons,
      gates, external_calls, status, set_hash, reason,
      researcher_confirmed, created_by, idempotency_key
    ) VALUES ($1, $2, $3, 'replay-only', $4::jsonb, $5::jsonb, $6::jsonb,
      $7, $8::jsonb, $9::jsonb, $10::jsonb, $11, $12, $13, TRUE,
      'researcher', $14) RETURNING *`,
    [makeId("HES"), input.projectId, input.evaluatorVersion,
      JSON.stringify(input.caseIds), JSON.stringify(input.evaluationIds),
      JSON.stringify(input.evaluationHashes), input.minCases,
      JSON.stringify(input.meanComparisons), JSON.stringify(input.gates),
      JSON.stringify(input.externalCalls), input.status, input.setHash,
      input.reason, input.idempotencyKey]
  );
  return { set: mapSet(result.rows[0]), created: true };
}
