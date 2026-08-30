import crypto from "node:crypto";
import { scanForSensitiveData } from "@auto-r/agent";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function mapEvent(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    itemId: row.item_id,
    scopeType: row.scope_type,
    scopeId: row.scope_id,
    eventType: row.event_type,
    payload: row.payload,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

function applyEvents(row, events) {
  const counts = { helpful: 0, harmful: 0, neutral: 0, notApplicable: 0 };
  let status = row.status;
  let trustLevel = row.trust_level;
  for (const event of events) {
    if (event.event_type === "helpful") counts.helpful += 1;
    if (event.event_type === "harmful") counts.harmful += 1;
    if (event.event_type === "neutral") counts.neutral += 1;
    if (event.event_type === "not-applicable") counts.notApplicable += 1;
    if (["activated", "conflicted", "deprecated", "superseded"].includes(event.event_type)) {
      status = event.event_type === "activated" ? "active" : event.event_type;
      if (event.event_type === "activated") trustLevel = "researcher-confirmed";
    }
    if (event.event_type === "rollback") status = "deprecated";
    if (event.event_type === "conflict") status = "conflicted";
  }
  return { status, trustLevel, ...counts };
}

function mapItem(row, events = []) {
  const effective = applyEvents(row, events);
  return {
    id: row.id,
    sequence: Number(row.sequence),
    scopeType: row.scope_type,
    scopeId: row.scope_id,
    programId: row.program_id,
    projectId: row.project_id,
    runId: row.run_id,
    category: row.category,
    content: row.content,
    applicability: row.applicability,
    nonApplicability: row.non_applicability,
    counterexamples: row.counterexamples,
    sourceProjectIds: row.source_project_ids,
    sourceRunIds: row.source_run_ids,
    sourceEventIds: row.source_event_ids,
    sourceArtifactIds: row.source_artifact_ids,
    sourceSpanIds: row.source_span_ids,
    supportingRecordIds: row.supporting_record_ids,
    privacyClass: row.privacy_class,
    confidence: Number(row.confidence),
    trustLevel: effective.trustLevel,
    status: effective.status,
    version: Number(row.version),
    supersedesItemId: row.supersedes_item_id,
    evaluationVersion: row.evaluation_version,
    researcherConfirmed: row.researcher_confirmed,
    helpfulCount: effective.helpful,
    harmfulCount: effective.harmful,
    neutralCount: effective.neutral,
    notApplicableCount: effective.notApplicable,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at),
    events: events.map(mapEvent)
  };
}

async function eventsFor(itemId) {
  const result = await query("SELECT * FROM agent_playbook_item_events WHERE item_id = $1 ORDER BY sequence", [itemId]);
  return result.rows;
}

export async function getAgentPlaybookItem(itemId) {
  const result = await query("SELECT * FROM agent_playbook_items WHERE id = $1", [itemId]);
  if (!result.rowCount) throw new Error("Playbook Item not found");
  return mapItem(result.rows[0], await eventsFor(itemId));
}

export async function listAgentPlaybookItems({ scopeType = null, scopeId = null, programId = null, status = null, limit = 100 } = {}) {
  const clauses = [];
  const values = [];
  if (scopeType) { values.push(scopeType); clauses.push(`scope_type = $${values.length}`); }
  if (scopeId) { values.push(scopeId); clauses.push(`scope_id = $${values.length}`); }
  if (programId) { values.push(programId); clauses.push(`program_id = $${values.length}`); }
  values.push(Math.min(200, Math.max(1, Number(limit) || 100)));
  const result = await query(`SELECT * FROM agent_playbook_items ${clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""} ORDER BY sequence DESC LIMIT $${values.length}`, values);
  const items = [];
  for (const row of result.rows) {
    const item = mapItem(row, await eventsFor(row.id));
    if (!status || item.status === status) items.push(item);
  }
  return items;
}

export async function createAgentPlaybookItem({ scopeType, scopeId, programId = null, projectId = null, runId = null, category, content, applicability, nonApplicability, counterexamples, sourceProjectIds = [], sourceRunIds = [], sourceEventIds = [], sourceArtifactIds = [], sourceSpanIds = [], supportingRecordIds = [], privacyClass, confidence, trustLevel = "candidate", status = "candidate", version = 1, supersedesItemId = null, evaluationVersion = null, researcherConfirmed = false, createdBy = "reflector", idempotencyKey }) {
  const dlp = scanForSensitiveData({ content, applicability, nonApplicability, counterexamples });
  if (!dlp.safe) {
    const error = new Error("Playbook Item contains secret-like content");
    error.code = "PLAYBOOK_SECRET_LIKE_CONTENT";
    throw error;
  }
  const existing = await query("SELECT * FROM agent_playbook_items WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].content !== content || existing.rows[0].scope_id !== scopeId) throw new Error("Playbook Item idempotency key was used with different input");
    return { item: await getAgentPlaybookItem(existing.rows[0].id), created: false };
  }
  const result = await query(
    `INSERT INTO agent_playbook_items (
      id, scope_type, scope_id, program_id, project_id, run_id, category, content,
      applicability, non_applicability, counterexamples, source_project_ids,
      source_run_ids, source_event_ids, source_artifact_ids, source_span_ids,
      supporting_record_ids, privacy_class, confidence, trust_level, status,
      version, supersedes_item_id, evaluation_version, researcher_confirmed,
      created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11::jsonb,
      $12::jsonb, $13::jsonb, $14::jsonb, $15::jsonb, $16::jsonb, $17::jsonb,
      $18, $19, $20, $21, $22, $23, $24, $25, $26, $27)
    RETURNING *`,
    [makeId("PB"), scopeType, scopeId, programId || null, projectId || null, runId || null, category, content,
      JSON.stringify(applicability), JSON.stringify(nonApplicability), JSON.stringify(counterexamples), JSON.stringify(sourceProjectIds),
      JSON.stringify(sourceRunIds), JSON.stringify(sourceEventIds), JSON.stringify(sourceArtifactIds), JSON.stringify(sourceSpanIds),
      JSON.stringify(supportingRecordIds), privacyClass, confidence, trustLevel, status, version, supersedesItemId, evaluationVersion || null,
      researcherConfirmed === true, createdBy, idempotencyKey]
  );
  await query(
    `INSERT INTO agent_playbook_item_events (id, item_id, scope_type, scope_id, event_type, payload, researcher_confirmed, created_by, idempotency_key)
     VALUES ($1, $2, $3, $4, 'created', $5::jsonb, $6, $7, $8)`,
    [makeId("PBE"), result.rows[0].id, scopeType, scopeId, JSON.stringify({ category, version }), researcherConfirmed === true, createdBy, `${idempotencyKey}:created`]
  );
  return { item: await getAgentPlaybookItem(result.rows[0].id), created: true };
}

export async function appendAgentPlaybookItemEvent({ itemId, eventType, payload = {}, reason, researcherConfirmed = false, createdBy = "researcher", idempotencyKey }) {
  const item = await getAgentPlaybookItem(itemId);
  if (["conflict", "deprecated", "rollback"].includes(eventType) && researcherConfirmed !== true) throw new Error("Researcher confirmation is required for this Playbook event");
  const existing = await query("SELECT * FROM agent_playbook_item_events WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) return { item: await getAgentPlaybookItem(itemId), event: mapEvent(existing.rows[0]), created: false };
  const dlp = scanForSensitiveData(payload);
  if (!dlp.safe) {
    const error = new Error("Playbook event contains secret-like content");
    error.code = "PLAYBOOK_SECRET_LIKE_CONTENT";
    throw error;
  }
  const result = await query(
    `INSERT INTO agent_playbook_item_events (id, item_id, scope_type, scope_id, event_type, payload, researcher_confirmed, created_by, idempotency_key)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9)
     RETURNING *`,
    [makeId("PBE"), itemId, item.scopeType, item.scopeId, eventType, JSON.stringify({ ...payload, reason }), researcherConfirmed === true, createdBy, idempotencyKey]
  );
  return { item: await getAgentPlaybookItem(itemId), event: mapEvent(result.rows[0]), created: true };
}
