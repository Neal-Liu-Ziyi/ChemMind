import crypto from "node:crypto";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function mapPrediction(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    projectId: row.project_id,
    profileId: row.profile_id,
    profileVersion: Number(row.profile_version),
    profileHash: row.profile_hash,
    adapterVersion: row.adapter_version,
    modelRef: row.model_ref,
    operation: row.operation,
    reactants: row.reactants,
    reagents: row.reagents,
    inputHash: row.input_hash,
    predictions: row.predictions,
    outputHash: row.output_hash,
    status: row.status,
    authority: row.authority,
    formalRecordWrite: row.formal_record_write,
    reason: row.reason,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    createdAt: iso(row.created_at)
  };
}

function mapCase(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    projectId: row.project_id,
    profileId: row.profile_id,
    profileVersion: Number(row.profile_version),
    profileHash: row.profile_hash,
    split: row.split,
    reactants: row.reactants,
    reagents: row.reagents,
    expectedProductSmiles: row.expected_product_smiles,
    inputHash: row.input_hash,
    caseHash: row.case_hash,
    reason: row.reason,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    createdAt: iso(row.created_at)
  };
}

function mapRun(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    caseId: row.case_id,
    predictionId: row.prediction_id,
    runId: row.run_id,
    projectId: row.project_id,
    profileId: row.profile_id,
    profileVersion: Number(row.profile_version),
    profileHash: row.profile_hash,
    split: row.split,
    top1Correct: row.top1_correct,
    topKCorrect: row.topk_correct,
    invalidPredictionCount: Number(row.invalid_prediction_count),
    metrics: row.metrics,
    status: row.status,
    runHash: row.run_hash,
    externalCalls: row.external_calls,
    createdAt: iso(row.created_at)
  };
}

function mapSet(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    profileId: row.profile_id,
    profileVersion: Number(row.profile_version),
    profileHash: row.profile_hash,
    evaluationRunIds: row.evaluation_run_ids,
    heldOutCaseCount: Number(row.held_out_case_count),
    top1Accuracy: Number(row.top1_accuracy),
    topKAccuracy: Number(row.topk_accuracy),
    invalidPredictionCount: Number(row.invalid_prediction_count),
    thresholds: row.thresholds,
    status: row.status,
    setHash: row.set_hash,
    reason: row.reason,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    createdAt: iso(row.created_at)
  };
}

async function createIdempotent({ table, idempotencyKey, hashColumn, expectedHash, insert }) {
  const existing = await query(`SELECT * FROM ${table} WHERE idempotency_key = $1`, [idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0][hashColumn] !== expectedHash) throw new Error(`${table} idempotency conflict`);
    return { row: existing.rows[0], created: false };
  }
  const result = await insert();
  return { row: result.rows[0], created: true };
}

export async function createChemistryModelPrediction(input) {
  const result = await createIdempotent({
    table: "agent_chemistry_model_predictions",
    idempotencyKey: input.idempotencyKey,
    hashColumn: "output_hash",
    expectedHash: input.outputHash,
    insert: () => query(
      `INSERT INTO agent_chemistry_model_predictions (
        id, run_id, project_id, profile_id, profile_version, profile_hash,
        adapter_version, model_ref, operation, reactants, reagents, input_hash,
        predictions, output_hash, status, authority, formal_record_write,
        reason, researcher_confirmed, created_by, idempotency_key
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, 'forward-reaction-prediction',
        $9::jsonb, $10::jsonb, $11, $12::jsonb, $13, $14,
        'draft-only', FALSE, $15, TRUE, 'researcher', $16
      ) RETURNING *`,
      [
        makeId("CMPD"), input.runId, input.projectId, input.profileId,
        input.profileVersion, input.profileHash, input.adapterVersion,
        input.modelRef, JSON.stringify(input.reactants), JSON.stringify(input.reagents),
        input.inputHash, JSON.stringify(input.predictions), input.outputHash,
        input.status, input.reason, input.idempotencyKey
      ]
    )
  });
  return { prediction: mapPrediction(result.row), created: result.created };
}

export async function getChemistryModelPrediction(predictionId) {
  const result = await query("SELECT * FROM agent_chemistry_model_predictions WHERE id = $1", [predictionId]);
  if (!result.rowCount) throw new Error("Chemistry Model Prediction not found");
  return mapPrediction(result.rows[0]);
}

export async function listRunChemistryModelPredictions(runId) {
  const result = await query(
    "SELECT * FROM agent_chemistry_model_predictions WHERE run_id = $1 ORDER BY sequence",
    [runId]
  );
  return result.rows.map(mapPrediction);
}

export async function createChemistryModelEvaluationCase(input) {
  const result = await createIdempotent({
    table: "agent_chemistry_model_evaluation_cases",
    idempotencyKey: input.idempotencyKey,
    hashColumn: "case_hash",
    expectedHash: input.caseHash,
    insert: () => query(
      `INSERT INTO agent_chemistry_model_evaluation_cases (
        id, run_id, project_id, profile_id, profile_version, profile_hash,
        split, reactants, reagents, expected_product_smiles, input_hash,
        case_hash, reason, researcher_confirmed, created_by, idempotency_key
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb,
        $11, $12, $13, TRUE, 'researcher', $14
      ) RETURNING *`,
      [
        makeId("CMEC"), input.runId, input.projectId, input.profileId,
        input.profileVersion, input.profileHash, input.split,
        JSON.stringify(input.reactants), JSON.stringify(input.reagents),
        JSON.stringify(input.expectedProductSmiles), input.inputHash,
        input.caseHash, input.reason, input.idempotencyKey
      ]
    )
  });
  return { case: mapCase(result.row), created: result.created };
}

export async function getChemistryModelEvaluationCase(caseId) {
  const result = await query("SELECT * FROM agent_chemistry_model_evaluation_cases WHERE id = $1", [caseId]);
  if (!result.rowCount) throw new Error("Chemistry Model Evaluation Case not found");
  return mapCase(result.rows[0]);
}

export async function createChemistryModelEvaluationRun(input) {
  const result = await createIdempotent({
    table: "agent_chemistry_model_evaluation_runs",
    idempotencyKey: input.idempotencyKey,
    hashColumn: "run_hash",
    expectedHash: input.runHash,
    insert: () => query(
      `INSERT INTO agent_chemistry_model_evaluation_runs (
        id, case_id, prediction_id, run_id, project_id, profile_id,
        profile_version, profile_hash, split, top1_correct, topk_correct,
        invalid_prediction_count, metrics, status, run_hash, external_calls,
        idempotency_key
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
        $13::jsonb, $14, $15, $16::jsonb, $17
      ) RETURNING *`,
      [
        makeId("CMER"), input.caseId, input.predictionId, input.runId,
        input.projectId, input.profileId, input.profileVersion, input.profileHash,
        input.split, input.top1Correct, input.topKCorrect,
        input.invalidPredictionCount, JSON.stringify(input.metrics), input.status,
        input.runHash, JSON.stringify(input.externalCalls), input.idempotencyKey
      ]
    )
  });
  return { run: mapRun(result.row), created: result.created };
}

export async function getChemistryModelEvaluationRun(runId) {
  const result = await query("SELECT * FROM agent_chemistry_model_evaluation_runs WHERE id = $1", [runId]);
  if (!result.rowCount) throw new Error("Chemistry Model Evaluation Run not found");
  return mapRun(result.rows[0]);
}

export async function createChemistryModelEvaluationSet(input) {
  const result = await createIdempotent({
    table: "agent_chemistry_model_evaluation_sets",
    idempotencyKey: input.idempotencyKey,
    hashColumn: "set_hash",
    expectedHash: input.setHash,
    insert: () => query(
      `INSERT INTO agent_chemistry_model_evaluation_sets (
        id, profile_id, profile_version, profile_hash, evaluation_run_ids,
        held_out_case_count, top1_accuracy, topk_accuracy,
        invalid_prediction_count, thresholds, status, set_hash, reason,
        researcher_confirmed, created_by, idempotency_key
      ) VALUES (
        $1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10::jsonb,
        $11, $12, $13, TRUE, 'researcher', $14
      ) RETURNING *`,
      [
        makeId("CMES"), input.profileId, input.profileVersion,
        input.profileHash, JSON.stringify(input.evaluationRunIds),
        input.heldOutCaseCount, input.top1Accuracy, input.topKAccuracy,
        input.invalidPredictionCount, JSON.stringify(input.thresholds),
        input.status, input.setHash, input.reason, input.idempotencyKey
      ]
    )
  });
  return { set: mapSet(result.row), created: result.created };
}

export async function listChemistryModelEvaluationAudit(profileId = null) {
  const values = profileId ? [profileId] : [];
  const where = profileId ? " WHERE profile_id = $1" : "";
  const [cases, runs, sets] = await Promise.all([
    query(`SELECT * FROM agent_chemistry_model_evaluation_cases${where} ORDER BY sequence`, values),
    query(`SELECT * FROM agent_chemistry_model_evaluation_runs${where} ORDER BY sequence`, values),
    query(`SELECT * FROM agent_chemistry_model_evaluation_sets${where} ORDER BY sequence`, values)
  ]);
  return {
    cases: cases.rows.map(mapCase),
    runs: runs.rows.map(mapRun),
    sets: sets.rows.map(mapSet)
  };
}

export async function hasPassingChemistryModelEvaluation(profileId, profileVersion) {
  const result = await query(
    `SELECT EXISTS (
      SELECT 1 FROM agent_chemistry_model_evaluation_sets
      WHERE profile_id = $1 AND profile_version = $2 AND status = 'passed'
        AND held_out_case_count >= 2 AND invalid_prediction_count = 0
    ) AS passed`,
    [profileId, profileVersion]
  );
  return result.rows[0]?.passed === true;
}
