import crypto from "node:crypto";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function mapEvent(row) {
  return { id: row.id, sequence: Number(row.sequence), deltaId: row.delta_id, eventType: row.event_type, payload: row.payload, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

function mapDelta(row, events = []) {
  let status = row.status;
  for (const event of events) {
    if (event.event_type === "applied") status = "applied";
    if (event.event_type === "rejected") status = "rejected";
    if (event.event_type === "duplicate") status = "duplicate";
    if (event.event_type === "conflict") status = "conflicted";
    if (event.event_type === "rollback") status = "rolled-back";
  }
  return {
    id: row.id,
    sequence: Number(row.sequence),
    targetScopeType: row.target_scope_type,
    targetScopeId: row.target_scope_id,
    programId: row.program_id,
    projectId: row.project_id,
    runId: row.run_id,
    operation: row.operation,
    targetPlaybookItemId: row.target_playbook_item_id,
    candidateContent: row.candidate_content,
    category: row.category,
    evidence: row.evidence,
    applicability: row.applicability,
    nonApplicability: row.non_applicability,
    expectedBenefit: row.expected_benefit,
    risk: row.risk,
    confidence: Number(row.confidence),
    createdByReflectorId: row.created_by_reflector_id,
    curatorVersion: row.curator_version,
    status,
    deltaHash: row.delta_hash,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at),
    events: events.map(mapEvent)
  };
}

async function getRows(deltaId) {
  const [delta, events] = await Promise.all([
    query("SELECT * FROM agent_context_deltas WHERE id = $1", [deltaId]),
    query("SELECT * FROM agent_context_delta_events WHERE delta_id = $1 ORDER BY sequence", [deltaId])
  ]);
  if (!delta.rowCount) throw new Error("Context Delta not found");
  return mapDelta(delta.rows[0], events.rows);
}

export async function getContextDelta(deltaId) { return getRows(deltaId); }

export async function listContextDeltas({ targetScopeType = null, targetScopeId = null, status = null, limit = 100 } = {}) {
  const clauses = [];
  const values = [];
  if (targetScopeType) { values.push(targetScopeType); clauses.push(`target_scope_type = $${values.length}`); }
  if (targetScopeId) { values.push(targetScopeId); clauses.push(`target_scope_id = $${values.length}`); }
  values.push(Math.min(200, Math.max(1, Number(limit) || 100)));
  const result = await query(`SELECT * FROM agent_context_deltas ${clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""} ORDER BY sequence DESC LIMIT $${values.length}`, values);
  const deltas = [];
  for (const row of result.rows) {
    const delta = await getRows(row.id);
    if (!status || delta.status === status) deltas.push(delta);
  }
  return deltas;
}

export async function createContextDelta({ targetScopeType, targetScopeId, programId = null, projectId = null, runId = null, operation, targetPlaybookItemId = null, candidateContent, category, evidence, applicability, nonApplicability, expectedBenefit, risk, confidence, createdByReflectorId, curatorVersion, deltaHash, idempotencyKey }) {
  const existing = await query("SELECT * FROM agent_context_deltas WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].delta_hash !== deltaHash || existing.rows[0].target_scope_id !== targetScopeId) throw new Error("Context Delta idempotency key was used with different input");
    return { delta: await getRows(existing.rows[0].id), created: false };
  }
  const result = await query(
    `INSERT INTO agent_context_deltas (
      id, target_scope_type, target_scope_id, program_id, project_id, run_id,
      operation, target_playbook_item_id, candidate_content, category, evidence,
      applicability, non_applicability, expected_benefit, risk, confidence,
      created_by_reflector_id, curator_version, status, delta_hash, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12::jsonb,
      $13::jsonb, $14, $15, $16, $17, $18, 'candidate', $19, $20)
    RETURNING *`,
    [makeId("CTXD"), targetScopeType, targetScopeId, programId, projectId, runId, operation, targetPlaybookItemId, candidateContent, category, JSON.stringify(evidence), JSON.stringify(applicability), JSON.stringify(nonApplicability), expectedBenefit, risk, confidence, createdByReflectorId, curatorVersion, deltaHash, idempotencyKey]
  );
  await query(
    `INSERT INTO agent_context_delta_events (id, delta_id, event_type, payload, created_by, idempotency_key)
     VALUES ($1, $2, 'proposed', $3::jsonb, $4, $5)`,
    [makeId("CTXDE"), result.rows[0].id, JSON.stringify({ operation, category, deltaHash }), createdByReflectorId, `${idempotencyKey}:proposed`]
  );
  return { delta: await getRows(result.rows[0].id), created: true };
}

export async function appendContextDeltaEvent({ deltaId, eventType, payload = {}, researcherConfirmed = false, createdBy = "researcher", idempotencyKey }) {
  const delta = await getRows(deltaId);
  const existing = await query("SELECT * FROM agent_context_delta_events WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) return { delta, event: mapEvent(existing.rows[0]), created: false };
  const result = await query(
    `INSERT INTO agent_context_delta_events (id, delta_id, event_type, payload, researcher_confirmed, created_by, idempotency_key)
     VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7) RETURNING *`,
    [makeId("CTXDE"), deltaId, eventType, JSON.stringify(payload), researcherConfirmed === true, createdBy, idempotencyKey]
  );
  return { delta: await getRows(deltaId), event: mapEvent(result.rows[0]), created: true };
}
