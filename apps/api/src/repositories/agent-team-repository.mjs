import crypto from "node:crypto";
import { query, withTransaction } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();
const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;

function mapTask(row, returns = []) {
  const returned = returns.some((item) => item.task_id === row.id);
  return {
    id: row.id,
    sequence: Number(row.sequence),
    planId: row.plan_id,
    runId: row.run_id,
    taskKey: row.task_key,
    taskId: row.task_key,
    workerRole: row.worker_role,
    objective: row.objective,
    inputRefs: row.input_refs,
    allowedTools: row.allowed_tools,
    allowedSkills: row.allowed_skills,
    sharedMemoryIds: row.shared_memory_ids,
    outputSchema: row.output_schema,
    maxTokens: Number(row.max_tokens),
    maxToolCalls: Number(row.max_tool_calls),
    maxDurationSeconds: Number(row.max_duration_seconds),
    sideEffectLevel: row.side_effect_level,
    informationCutoff: iso(row.information_cutoff),
    status: returned ? "returned" : row.status,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

function mapHandoff(row) {
  return { id: row.id, sequence: Number(row.sequence), planId: row.plan_id, taskId: row.task_id, runId: row.run_id, handoff: row.handoff, handoffHash: row.handoff_hash, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

function mapReturn(row) {
  return { id: row.id, sequence: Number(row.sequence), planId: row.plan_id, taskId: row.task_id, runId: row.run_id, status: row.status, returnArtifact: row.return_artifact, sourceArtifactIds: row.source_artifact_ids, sourceSpanIds: row.source_span_ids, findings: row.findings, unknowns: row.unknowns, conflicts: row.conflicts, returnHash: row.return_hash, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

function mapEvent(row) {
  return { id: row.id, sequence: Number(row.sequence), planId: row.plan_id, taskId: row.task_id, runId: row.run_id, eventType: row.event_type, payload: row.payload, payloadHash: row.payload_hash, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

async function loadPlan(planId) {
  const [plan, tasks, handoffs, returns, events] = await Promise.all([
    query("SELECT * FROM agent_team_plans WHERE id = $1", [planId]),
    query("SELECT * FROM agent_team_tasks WHERE plan_id = $1 ORDER BY sequence", [planId]),
    query("SELECT * FROM agent_team_handoffs WHERE plan_id = $1 ORDER BY sequence", [planId]),
    query("SELECT * FROM agent_team_returns WHERE plan_id = $1 ORDER BY sequence", [planId]),
    query("SELECT * FROM agent_team_events WHERE plan_id = $1 ORDER BY sequence", [planId])
  ]);
  if (!plan.rowCount) throw new Error("Team Plan not found");
  const terminalEvent = [...events.rows].reverse().find((event) => ["completed", "partial", "failed", "blocked"].includes(event.event_type));
  return {
    id: plan.rows[0].id,
    sequence: Number(plan.rows[0].sequence),
    runId: plan.rows[0].run_id,
    projectId: plan.rows[0].project_id,
    programId: plan.rows[0].program_id,
    supervisorAgentId: plan.rows[0].supervisor_agent_id,
    objective: plan.rows[0].objective,
    plan: plan.rows[0].plan,
    planHash: plan.rows[0].plan_hash,
    status: terminalEvent?.event_type || plan.rows[0].status,
    researcherConfirmed: plan.rows[0].researcher_confirmed,
    createdBy: plan.rows[0].created_by,
    idempotencyKey: plan.rows[0].idempotency_key,
    createdAt: iso(plan.rows[0].created_at),
    tasks: tasks.rows.map((row) => mapTask(row, returns.rows)),
    handoffs: handoffs.rows.map(mapHandoff),
    returns: returns.rows.map(mapReturn),
    events: events.rows.map(mapEvent)
  };
}

export async function getAgentTeamPlan(planId) { return loadPlan(planId); }

export async function listRunAgentTeamPlans(runId) {
  const result = await query("SELECT id FROM agent_team_plans WHERE run_id = $1 ORDER BY sequence", [runId]);
  return Promise.all(result.rows.map((row) => loadPlan(row.id)));
}

export async function createAgentTeamPlan({ runId, projectId, programId, supervisorAgentId, objective, plan, planHash, createdBy = "researcher", idempotencyKey }) {
  const existing = await query("SELECT id, plan_hash FROM agent_team_plans WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].plan_hash !== planHash) throw new Error("Team Plan idempotency key was used with different input");
    return { plan: await loadPlan(existing.rows[0].id), created: false };
  }
  const planId = makeId("TSP");
  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO agent_team_plans (id, run_id, project_id, program_id, supervisor_agent_id, objective, plan, plan_hash, status, researcher_confirmed, created_by, idempotency_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, 'planned', TRUE, $9, $10)`,
      [planId, runId, projectId, programId, supervisorAgentId, objective, JSON.stringify(plan), planHash, createdBy, idempotencyKey]
    );
    for (const task of plan.tasks) {
      await client.query(
        `INSERT INTO agent_team_tasks (id, plan_id, run_id, task_key, worker_role, objective, input_refs, allowed_tools, allowed_skills, shared_memory_ids, output_schema, max_tokens, max_tool_calls, max_duration_seconds, side_effect_level, information_cutoff, status, idempotency_key)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10::jsonb, $11, $12, $13, $14, $15, $16, 'planned', $17)`,
        [makeId("TST"), planId, runId, task.taskId, task.workerRole, task.objective, JSON.stringify(task.inputRefs), JSON.stringify(task.allowedTools), JSON.stringify(task.allowedSkills), JSON.stringify(task.sharedMemoryIds), task.outputSchema, task.maxTokens, task.maxToolCalls, task.maxDurationSeconds, task.sideEffectLevel, task.informationCutoff, `${idempotencyKey}:task:${task.taskId}`]
      );
    }
    await client.query(
      `INSERT INTO agent_team_events (id, plan_id, run_id, event_type, payload, payload_hash, created_by, idempotency_key)
       VALUES ($1, $2, $3, 'planned', $4::jsonb, $5, $6, $7)`,
      [makeId("TSE"), planId, runId, JSON.stringify({ taskCount: plan.tasks.length, planHash }), planHash, createdBy, `${idempotencyKey}:planned`]
    );
  });
  return { plan: await loadPlan(planId), created: true };
}

export async function createAgentTeamHandoff({ planId, taskId, runId, handoff, handoffHash, createdBy, idempotencyKey }) {
  const existing = await query("SELECT * FROM agent_team_handoffs WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) return { handoff: mapHandoff(existing.rows[0]), created: false };
  const result = await query(
    `INSERT INTO agent_team_handoffs (id, plan_id, task_id, run_id, handoff, handoff_hash, created_by, idempotency_key)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8) RETURNING *`,
    [makeId("TSH"), planId, taskId, runId, JSON.stringify(handoff), handoffHash, createdBy, idempotencyKey]
  );
  await query(
    `INSERT INTO agent_team_events (id, plan_id, task_id, run_id, event_type, payload, payload_hash, created_by, idempotency_key)
     VALUES ($1, $2, $3, $4, 'handoff', $5::jsonb, $6, $7, $8)`,
    [makeId("TSE"), planId, taskId, runId, JSON.stringify({ handoffHash }), handoffHash, createdBy, `${idempotencyKey}:event`]
  );
  return { handoff: mapHandoff(result.rows[0]), created: true };
}

export async function createAgentTeamReturn({ planId, taskId, runId, status, returnArtifact, sourceArtifactIds = [], sourceSpanIds = [], findings = [], unknowns = [], conflicts = [], returnHash, createdBy, idempotencyKey }) {
  const existing = await query("SELECT * FROM agent_team_returns WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) return { returnRecord: mapReturn(existing.rows[0]), created: false };
  const result = await query(
    `INSERT INTO agent_team_returns (id, plan_id, task_id, run_id, status, return_artifact, source_artifact_ids, source_span_ids, findings, unknowns, conflicts, return_hash, created_by, idempotency_key)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9::jsonb, $10::jsonb, $11::jsonb, $12, $13, $14) RETURNING *`,
    [makeId("TSR"), planId, taskId, runId, status, JSON.stringify(returnArtifact), JSON.stringify(sourceArtifactIds), JSON.stringify(sourceSpanIds), JSON.stringify(findings), JSON.stringify(unknowns), JSON.stringify(conflicts), returnHash, createdBy, idempotencyKey]
  );
  await query(
    `INSERT INTO agent_team_events (id, plan_id, task_id, run_id, event_type, payload, payload_hash, created_by, idempotency_key)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9)`,
    [makeId("TSE"), planId, taskId, runId, status, JSON.stringify({ returnHash, findingCount: findings.length, unknownCount: unknowns.length, conflictCount: conflicts.length }), returnHash, createdBy, `${idempotencyKey}:event`]
  );
  return { returnRecord: mapReturn(result.rows[0]), created: true };
}

export async function appendAgentTeamEvent({ planId, taskId = null, runId, eventType, payload = {}, payloadHash = hash(payload), createdBy, idempotencyKey }) {
  const existing = await query("SELECT * FROM agent_team_events WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) return mapEvent(existing.rows[0]);
  const result = await query(
    `INSERT INTO agent_team_events (id, plan_id, task_id, run_id, event_type, payload, payload_hash, created_by, idempotency_key)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9) RETURNING *`,
    [makeId("TSE"), planId, taskId, runId, eventType, JSON.stringify(payload), payloadHash, createdBy, idempotencyKey]
  );
  return mapEvent(result.rows[0]);
}
