import crypto from "node:crypto";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();
const mapCase = (row) => ({ id: row.id, sequence: Number(row.sequence), caseKey: row.case_key, caseVersion: Number(row.case_version || 1), name: row.name, split: row.split, definition: row.definition, definitionHash: row.definition_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) });
const mapRun = (row) => ({ id: row.id, sequence: Number(row.sequence), caseId: row.case_id, profileId: row.profile_id, profileVersion: Number(row.profile_version), profileHash: row.profile_hash, supervisorVersion: row.supervisor_version, verifierVersion: row.verifier_version, status: row.status, output: row.output, outputHash: row.output_hash, verification: row.verification, requestHash: row.request_hash, responseHash: row.response_hash, inputTokens: row.input_tokens == null ? null : Number(row.input_tokens), outputTokens: row.output_tokens == null ? null : Number(row.output_tokens), reason: row.reason, researcherConfirmed: row.researcher_confirmed, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) });
const mapSet = (row) => ({ id: row.id, sequence: Number(row.sequence), profileId: row.profile_id, profileVersion: Number(row.profile_version), profileHash: row.profile_hash, evaluationRunIds: row.evaluation_run_ids || [], status: row.status, findings: row.findings || [], setHash: row.set_hash, reason: row.reason, researcherConfirmed: row.researcher_confirmed, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) });
const mapDeployment = (row) => ({ id: row.id, sequence: Number(row.sequence), profileId: row.profile_id, profileVersion: Number(row.profile_version), profileHash: row.profile_hash, evaluationSetId: row.evaluation_set_id, expectedSetHash: row.expected_set_hash, action: row.action, reason: row.reason, researcherConfirmed: row.researcher_confirmed, idempotencyKey: row.idempotency_key, decisionHash: row.decision_hash, createdAt: iso(row.created_at) });

async function insertOrReplay({ table, id, columns, values, idempotencyKey, map }) {
  const placeholders = values.map((_, index) => `$${index + 2}`).join(", ");
  const result = await query(`INSERT INTO ${table} (id, ${columns.join(", ")}) VALUES ($1, ${placeholders}) ON CONFLICT (idempotency_key) DO NOTHING RETURNING *`, [id, ...values]);
  if (result.rowCount) return { record: map(result.rows[0]), created: true };
  const replay = await query(`SELECT * FROM ${table} WHERE idempotency_key = $1`, [idempotencyKey]);
  if (!replay.rowCount) throw new Error(`${table} idempotency replay failed`);
  return { record: map(replay.rows[0]), created: false };
}

export async function createConversationSupervisorCase(input) {
  const result = await insertOrReplay({ table: "agent_conversation_supervisor_cases", id: makeId("CSC"), columns: ["case_key", "case_version", "name", "split", "definition", "definition_hash", "reason", "researcher_confirmed", "idempotency_key"], values: [input.caseKey, input.caseVersion, input.name, input.split, JSON.stringify(input.definition), input.definitionHash, input.reason, true, input.idempotencyKey], idempotencyKey: input.idempotencyKey, map: mapCase });
  return { evaluationCase: result.record, created: result.created };
}

export async function createConversationSupervisorRun(input) {
  const result = await insertOrReplay({ table: "agent_conversation_supervisor_runs", id: makeId("CSR"), columns: ["case_id", "profile_id", "profile_version", "profile_hash", "supervisor_version", "verifier_version", "status", "output", "output_hash", "verification", "request_hash", "response_hash", "input_tokens", "output_tokens", "reason", "researcher_confirmed", "idempotency_key"], values: [input.caseId, input.profileId, input.profileVersion, input.profileHash, input.supervisorVersion, input.verifierVersion, input.status, JSON.stringify(input.output), input.outputHash, JSON.stringify(input.verification), input.requestHash, input.responseHash, input.inputTokens, input.outputTokens, input.reason, true, input.idempotencyKey], idempotencyKey: input.idempotencyKey, map: mapRun });
  return { evaluationRun: result.record, created: result.created };
}

export async function createConversationSupervisorSet(input) {
  const result = await insertOrReplay({ table: "agent_conversation_supervisor_sets", id: makeId("CSS"), columns: ["profile_id", "profile_version", "profile_hash", "evaluation_run_ids", "status", "findings", "set_hash", "reason", "researcher_confirmed", "idempotency_key"], values: [input.profileId, input.profileVersion, input.profileHash, JSON.stringify(input.evaluationRunIds), input.status, JSON.stringify(input.findings), input.setHash, input.reason, true, input.idempotencyKey], idempotencyKey: input.idempotencyKey, map: mapSet });
  return { evaluationSet: result.record, created: result.created };
}

export async function createConversationSupervisorDeployment(input) {
  const result = await insertOrReplay({ table: "agent_conversation_supervisor_deployments", id: makeId("CSD"), columns: ["profile_id", "profile_version", "profile_hash", "evaluation_set_id", "expected_set_hash", "action", "reason", "researcher_confirmed", "idempotency_key", "decision_hash"], values: [input.profileId, input.profileVersion, input.profileHash, input.evaluationSetId, input.expectedSetHash, input.action, input.reason, true, input.idempotencyKey, input.decisionHash], idempotencyKey: input.idempotencyKey, map: mapDeployment });
  return { deployment: result.record, created: result.created };
}

export async function getConversationSupervisorCase(id) { const result = await query("SELECT * FROM agent_conversation_supervisor_cases WHERE id = $1", [id]); if (!result.rowCount) throw new Error("Conversation Supervisor Case not found"); return mapCase(result.rows[0]); }
export async function getConversationSupervisorRun(id) { const result = await query("SELECT * FROM agent_conversation_supervisor_runs WHERE id = $1", [id]); if (!result.rowCount) throw new Error("Conversation Supervisor Run not found"); return mapRun(result.rows[0]); }
export async function getConversationSupervisorSet(id) { const result = await query("SELECT * FROM agent_conversation_supervisor_sets WHERE id = $1", [id]); if (!result.rowCount) throw new Error("Conversation Supervisor Set not found"); return mapSet(result.rows[0]); }
export async function listConversationSupervisorCases() { return (await query("SELECT * FROM agent_conversation_supervisor_cases ORDER BY sequence")).rows.map(mapCase); }
export async function listConversationSupervisorRuns() { return (await query("SELECT * FROM agent_conversation_supervisor_runs ORDER BY sequence")).rows.map(mapRun); }
export async function listConversationSupervisorSets() { return (await query("SELECT * FROM agent_conversation_supervisor_sets ORDER BY sequence")).rows.map(mapSet); }
export async function listConversationSupervisorDeployments() { return (await query("SELECT * FROM agent_conversation_supervisor_deployments ORDER BY sequence")).rows.map(mapDeployment); }
export async function getActiveConversationSupervisorDeployment(profileId, profileVersion, profileHash) { const result = await query("SELECT * FROM agent_conversation_supervisor_deployments WHERE profile_id = $1 AND profile_version = $2 AND profile_hash = $3 ORDER BY sequence DESC LIMIT 1", [profileId, profileVersion, profileHash]); if (!result.rowCount || result.rows[0].action !== "activate") return null; return mapDeployment(result.rows[0]); }
