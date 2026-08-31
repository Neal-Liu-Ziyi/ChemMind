import crypto from "node:crypto";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value ? new Date(value).toISOString() : null;

function mapCase(row) { return { id: row.id, sequence: Number(row.sequence), name: row.name, researchMode: row.research_mode, split: row.split, definition: row.definition, definitionHash: row.definition_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdAt: iso(row.created_at) }; }
function mapRun(row) { return { id: row.id, sequence: Number(row.sequence), caseId: row.case_id, profileId: row.profile_id, profileVersion: Number(row.profile_version), profileHash: row.profile_hash, generatorVersion: row.generator_version, verifierVersion: row.verifier_version, status: row.status, output: row.output, outputHash: row.output_hash, verification: row.verification, requestHash: row.request_hash, responseHash: row.response_hash, inputTokens: row.input_tokens == null ? null : Number(row.input_tokens), outputTokens: row.output_tokens == null ? null : Number(row.output_tokens), metrics: row.metrics, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdAt: iso(row.created_at) }; }
function mapSet(row) { return { id: row.id, sequence: Number(row.sequence), profileId: row.profile_id, profileVersion: Number(row.profile_version), profileHash: row.profile_hash, evaluationRunIds: row.evaluation_run_ids, status: row.status, metrics: row.metrics, findings: row.findings, setHash: row.set_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdAt: iso(row.created_at) }; }
function mapDecision(row) { return { id: row.id, sequence: Number(row.sequence), profileId: row.profile_id, profileVersion: Number(row.profile_version), profileHash: row.profile_hash, evaluationSetId: row.evaluation_set_id, expectedSetHash: row.expected_set_hash, action: row.action, reason: row.reason, researcherConfirmed: row.researcher_confirmed, decisionHash: row.decision_hash, createdAt: iso(row.created_at) }; }

export async function createExperimentDesignEvaluationCase(input) {
  const result = await query(`INSERT INTO agent_experiment_design_evaluation_cases (id,name,research_mode,split,definition,definition_hash,reason,researcher_confirmed,idempotency_key) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,TRUE,$8) ON CONFLICT (idempotency_key) DO NOTHING RETURNING *`, [makeId("EDC"), input.name, input.researchMode, input.split, JSON.stringify(input.definition), input.definitionHash, input.reason, input.idempotencyKey]);
  if (result.rowCount) return { evaluationCase: mapCase(result.rows[0]), created: true };
  const existing = await query("SELECT * FROM agent_experiment_design_evaluation_cases WHERE idempotency_key=$1", [input.idempotencyKey]);
  if (!existing.rowCount || existing.rows[0].definition_hash !== input.definitionHash) throw new Error("Experiment Design Case idempotency conflict");
  return { evaluationCase: mapCase(existing.rows[0]), created: false };
}
export async function getExperimentDesignEvaluationCase(id) { const result = await query("SELECT * FROM agent_experiment_design_evaluation_cases WHERE id=$1", [id]); if (!result.rowCount) throw new Error("Experiment Design Case not found"); return mapCase(result.rows[0]); }
export async function listExperimentDesignEvaluationCases() { const result = await query("SELECT * FROM agent_experiment_design_evaluation_cases ORDER BY sequence"); return result.rows.map(mapCase); }

export async function createExperimentDesignEvaluationRun(input) {
  const result = await query(`INSERT INTO agent_experiment_design_evaluation_runs (id,case_id,profile_id,profile_version,profile_hash,generator_version,verifier_version,status,output,output_hash,verification,request_hash,response_hash,input_tokens,output_tokens,metrics,reason,researcher_confirmed,idempotency_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11::jsonb,$12,$13,$14,$15,$16::jsonb,$17,TRUE,$18) ON CONFLICT (idempotency_key) DO NOTHING RETURNING *`, [makeId("EDR"), input.caseId, input.profileId, input.profileVersion, input.profileHash, input.generatorVersion, input.verifierVersion, input.status, JSON.stringify(input.output), input.outputHash, JSON.stringify(input.verification), input.requestHash, input.responseHash, input.inputTokens, input.outputTokens, JSON.stringify(input.metrics), input.reason, input.idempotencyKey]);
  if (result.rowCount) return { evaluationRun: mapRun(result.rows[0]), created: true };
  const existing = await query("SELECT * FROM agent_experiment_design_evaluation_runs WHERE idempotency_key=$1", [input.idempotencyKey]);
  if (!existing.rowCount || existing.rows[0].output_hash !== input.outputHash || existing.rows[0].profile_hash !== input.profileHash) throw new Error("Experiment Design Run idempotency conflict");
  return { evaluationRun: mapRun(existing.rows[0]), created: false };
}
export async function getExperimentDesignEvaluationRun(id) { const result = await query("SELECT * FROM agent_experiment_design_evaluation_runs WHERE id=$1", [id]); if (!result.rowCount) throw new Error("Experiment Design Run not found"); return mapRun(result.rows[0]); }
export async function listExperimentDesignEvaluationRuns() { const result = await query("SELECT * FROM agent_experiment_design_evaluation_runs ORDER BY sequence"); return result.rows.map(mapRun); }

export async function createExperimentDesignEvaluationSet(input) {
  const result = await query(`INSERT INTO agent_experiment_design_evaluation_sets (id,profile_id,profile_version,profile_hash,evaluation_run_ids,status,metrics,findings,set_hash,reason,researcher_confirmed,idempotency_key) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7::jsonb,$8::jsonb,$9,$10,TRUE,$11) ON CONFLICT (idempotency_key) DO NOTHING RETURNING *`, [makeId("EDS"), input.profileId, input.profileVersion, input.profileHash, JSON.stringify(input.evaluationRunIds), input.status, JSON.stringify(input.metrics), JSON.stringify(input.findings), input.setHash, input.reason, input.idempotencyKey]);
  if (result.rowCount) return { evaluationSet: mapSet(result.rows[0]), created: true };
  const existing = await query("SELECT * FROM agent_experiment_design_evaluation_sets WHERE idempotency_key=$1", [input.idempotencyKey]);
  if (!existing.rowCount || existing.rows[0].set_hash !== input.setHash) throw new Error("Experiment Design Set idempotency conflict");
  return { evaluationSet: mapSet(existing.rows[0]), created: false };
}
export async function getExperimentDesignEvaluationSet(id) { const result = await query("SELECT * FROM agent_experiment_design_evaluation_sets WHERE id=$1", [id]); if (!result.rowCount) throw new Error("Experiment Design Set not found"); return mapSet(result.rows[0]); }
export async function listExperimentDesignEvaluationSets() { const result = await query("SELECT * FROM agent_experiment_design_evaluation_sets ORDER BY sequence"); return result.rows.map(mapSet); }

export async function createExperimentDesignDeploymentDecision(input) {
  const result = await query(`INSERT INTO agent_experiment_design_deployment_decisions (id,profile_id,profile_version,profile_hash,evaluation_set_id,expected_set_hash,action,reason,researcher_confirmed,idempotency_key,decision_hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,$9,$10) ON CONFLICT (idempotency_key) DO NOTHING RETURNING *`, [makeId("EDD"), input.profileId, input.profileVersion, input.profileHash, input.evaluationSetId, input.expectedSetHash, input.action, input.reason, input.idempotencyKey, input.decisionHash]);
  if (result.rowCount) return { decision: mapDecision(result.rows[0]), created: true };
  const existing = await query("SELECT * FROM agent_experiment_design_deployment_decisions WHERE idempotency_key=$1", [input.idempotencyKey]);
  if (!existing.rowCount || existing.rows[0].decision_hash !== input.decisionHash) throw new Error("Experiment Design Deployment idempotency conflict");
  return { decision: mapDecision(existing.rows[0]), created: false };
}
export async function listExperimentDesignDeploymentDecisions() { const result = await query("SELECT * FROM agent_experiment_design_deployment_decisions ORDER BY sequence"); return result.rows.map(mapDecision); }
export async function getActiveExperimentDesignDeployment(profileId, profileVersion, profileHash) { const result = await query("SELECT * FROM agent_experiment_design_deployment_decisions WHERE profile_id=$1 AND profile_version=$2 AND profile_hash=$3 ORDER BY sequence DESC LIMIT 1", [profileId, profileVersion, profileHash]); return result.rowCount && result.rows[0].action === "activate" ? mapDecision(result.rows[0]) : null; }
