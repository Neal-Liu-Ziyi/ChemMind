import crypto from "node:crypto";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function mapPlan(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    runStateVersion: Number(row.run_state_version),
    projectId: row.project_id,
    programId: row.program_id,
    agentId: row.agent_id,
    roleId: row.role_id,
    queryHash: row.query_hash,
    researchMode: row.research_mode,
    intent: row.intent,
    plan: row.plan,
    planHash: row.plan_hash,
    status: row.status,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

function mapEvent(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    planId: row.plan_id,
    runId: row.run_id,
    branchId: row.branch_id,
    eventType: row.event_type,
    payload: row.payload,
    payloadHash: row.payload_hash,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

function mapOutcome(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    planId: row.plan_id,
    runId: row.run_id,
    status: row.status,
    stopReason: row.stop_reason,
    observations: row.observations,
    sourceRefs: row.source_refs,
    toolCalls: Number(row.tool_calls),
    tokens: Number(row.tokens),
    elapsedSeconds: Number(row.elapsed_seconds),
    evidenceCoverage: Number(row.evidence_coverage),
    outcomeHash: row.outcome_hash,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

export async function createAgenticRetrievalPlan({ runId, runStateVersion, projectId, programId, agentId, roleId, queryHash, researchMode, intent, plan, planHash, idempotencyKey, createdBy = "researcher" }) {
  const existing = await query("SELECT * FROM agent_agentic_retrieval_plans WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].plan_hash !== planHash || existing.rows[0].run_id !== runId) throw new Error("Agentic Retrieval Plan idempotency key was used with different input");
    return { plan: mapPlan(existing.rows[0]), created: false };
  }
  const result = await query(
    `INSERT INTO agent_agentic_retrieval_plans (
      id, run_id, run_state_version, project_id, program_id, agent_id,
      role_id, query_hash, research_mode, intent, plan, plan_hash, status,
      researcher_confirmed, created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, 'planned', TRUE, $13, $14)
    RETURNING *`,
    [makeId("ARP"), runId, runStateVersion, projectId, programId, agentId, roleId, queryHash, researchMode, intent, JSON.stringify(plan), planHash, createdBy, idempotencyKey]
  );
  const row = result.rows[0];
  await query(
    `INSERT INTO agent_agentic_retrieval_events (id, plan_id, run_id, event_type, payload, payload_hash, created_by, idempotency_key)
     VALUES ($1, $2, $3, 'planned', $4::jsonb, $5, $6, $7)`,
    [makeId("ARE"), row.id, runId, JSON.stringify({ planHash, branchCount: plan.branches.length }), planHash, createdBy, `${idempotencyKey}:planned`]
  );
  return { plan: mapPlan(row), created: true };
}

export async function listRunAgenticRetrievalPlans(runId) {
  const [plans, events, outcomes] = await Promise.all([
    query("SELECT * FROM agent_agentic_retrieval_plans WHERE run_id = $1 ORDER BY sequence", [runId]),
    query("SELECT * FROM agent_agentic_retrieval_events WHERE run_id = $1 ORDER BY sequence", [runId]),
    query("SELECT * FROM agent_agentic_retrieval_outcomes WHERE run_id = $1 ORDER BY sequence", [runId])
  ]);
  return { plans: plans.rows.map(mapPlan), events: events.rows.map(mapEvent), outcomes: outcomes.rows.map(mapOutcome) };
}

export async function getAgenticRetrievalPlan(planId) {
  const result = await query("SELECT * FROM agent_agentic_retrieval_plans WHERE id = $1", [planId]);
  if (!result.rowCount) throw new Error("Agentic Retrieval Plan not found");
  return mapPlan(result.rows[0]);
}

export async function appendAgenticRetrievalEvent({ planId, runId, branchId = null, eventType, payload = {}, payloadHash, createdBy, idempotencyKey }) {
  const result = await query(
    `INSERT INTO agent_agentic_retrieval_events (id, plan_id, run_id, branch_id, event_type, payload, payload_hash, created_by, idempotency_key)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9)
     ON CONFLICT (idempotency_key) DO NOTHING
     RETURNING *`,
    [makeId("ARE"), planId, runId, branchId, eventType, JSON.stringify(payload), payloadHash || `sha256:${crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex")}`, createdBy, idempotencyKey]
  );
  if (result.rowCount) return mapEvent(result.rows[0]);
  const existing = await query("SELECT * FROM agent_agentic_retrieval_events WHERE idempotency_key = $1", [idempotencyKey]);
  return mapEvent(existing.rows[0]);
}

export async function createAgenticRetrievalOutcome({ planId, runId, status, stopReason = null, observations, sourceRefs, toolCalls, tokens, elapsedSeconds, evidenceCoverage, outcomeHash, createdBy, idempotencyKey }) {
  const existing = await query("SELECT * FROM agent_agentic_retrieval_outcomes WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) return { outcome: mapOutcome(existing.rows[0]), created: false };
  const result = await query(
    `INSERT INTO agent_agentic_retrieval_outcomes (
      id, plan_id, run_id, status, stop_reason, observations, source_refs,
      tool_calls, tokens, elapsed_seconds, evidence_coverage, outcome_hash,
      created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10, $11, $12, $13, $14)
    RETURNING *`,
    [makeId("ARO"), planId, runId, status, stopReason, JSON.stringify(observations), JSON.stringify(sourceRefs), toolCalls, tokens, elapsedSeconds, evidenceCoverage, outcomeHash, createdBy, idempotencyKey]
  );
  return { outcome: mapOutcome(result.rows[0]), created: true };
}

export async function getAgenticRetrievalOutcomeByIdempotencyKey(idempotencyKey) {
  if (!idempotencyKey) return null;
  const result = await query("SELECT * FROM agent_agentic_retrieval_outcomes WHERE idempotency_key = $1", [idempotencyKey]);
  return result.rowCount ? mapOutcome(result.rows[0]) : null;
}

export async function listRunAgenticRetrievalOutcomes(runId) {
  const result = await query("SELECT * FROM agent_agentic_retrieval_outcomes WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapOutcome);
}
