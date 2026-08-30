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

function mapAttempt(row) { return { id: row.id, sequence: Number(row.sequence), planId: row.plan_id, taskId: row.task_id, runId: row.run_id, attemptNumber: Number(row.attempt_number), status: row.status, strategyHash: row.strategy_hash, objectiveHash: row.objective_hash, contextManifestId: row.context_manifest_id, returnId: row.return_id, sandboxIds: row.sandbox_ids || [], toolInvocationIds: row.tool_invocation_ids || [], workerInvocationIds: row.worker_invocation_ids || [], errorCode: row.error_code, receiptHash: row.receipt_hash, createdBy: row.created_by, createdAt: iso(row.created_at) }; }
function mapMergeVerification(row) { return { id: row.id, sequence: Number(row.sequence), planId: row.plan_id, runId: row.run_id, mergeHash: row.merge_hash, returnIds: row.return_ids || [], verifierVersion: row.verifier_version, status: row.status, classification: row.classification, findings: row.findings || [], gates: row.gates || {}, verificationHash: row.verification_hash, createdBy: row.created_by, createdAt: iso(row.created_at) }; }
function mapCancellation(row) { return { id: row.id, sequence: Number(row.sequence), planId: row.plan_id, runId: row.run_id, reason: row.reason, researcherConfirmed: row.researcher_confirmed, requestHash: row.request_hash, createdBy: row.created_by, createdAt: iso(row.created_at) }; }
function mapRetry(row) { return { id: row.id, sequence: Number(row.sequence), planId: row.plan_id, taskId: row.task_id, runId: row.run_id, previousReturnId: row.previous_return_id, attemptNumber: Number(row.attempt_number), changedStrategy: row.changed_strategy, revisedObjective: row.revised_objective, reason: row.reason, researcherConfirmed: row.researcher_confirmed, decisionHash: row.decision_hash, createdBy: row.created_by, createdAt: iso(row.created_at) }; }

async function loadPlan(planId) {
  const [plan, tasks, handoffs, returns, events, attempts, mergeVerifications, cancellations, retries] = await Promise.all([
    query("SELECT * FROM agent_team_plans WHERE id = $1", [planId]),
    query("SELECT * FROM agent_team_tasks WHERE plan_id = $1 ORDER BY sequence", [planId]),
    query("SELECT * FROM agent_team_handoffs WHERE plan_id = $1 ORDER BY sequence", [planId]),
    query("SELECT * FROM agent_team_returns WHERE plan_id = $1 ORDER BY sequence", [planId]),
    query("SELECT * FROM agent_team_events WHERE plan_id = $1 ORDER BY sequence", [planId]),
    query("SELECT * FROM agent_team_task_attempts WHERE plan_id = $1 ORDER BY sequence", [planId]),
    query("SELECT * FROM agent_team_merge_verifications WHERE plan_id = $1 ORDER BY sequence", [planId]),
    query("SELECT * FROM agent_team_cancellation_requests WHERE plan_id = $1 ORDER BY sequence", [planId]),
    query("SELECT * FROM agent_team_retry_decisions WHERE plan_id = $1 ORDER BY sequence", [planId])
  ]);
  if (!plan.rowCount) throw new Error("Team Plan not found");
  const terminalEvent = [...events.rows].reverse().find((event) => ["completed", "partial", "failed", "blocked", "cancelled", "unsafe-invalid"].includes(event.event_type));
  const mappedTasks = tasks.rows.map((row) => mapTask(row, returns.rows));
  const taskKeyById = new Map(mappedTasks.map((task) => [task.id, task.taskKey]));
  const mappedReturns = returns.rows.map((row) => ({ ...mapReturn(row), taskKey: taskKeyById.get(row.task_id) || null }));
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
    tasks: mappedTasks,
    handoffs: handoffs.rows.map(mapHandoff),
    returns: mappedReturns,
    events: events.rows.map(mapEvent),
    attempts: attempts.rows.map(mapAttempt),
    mergeVerifications: mergeVerifications.rows.map(mapMergeVerification),
    cancellationRequests: cancellations.rows.map(mapCancellation),
    retryDecisions: retries.rows.map(mapRetry)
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
  if (existing.rowCount) {
    if (existing.rows[0].plan_id !== planId || existing.rows[0].task_id !== taskId || existing.rows[0].handoff_hash !== handoffHash) throw new Error("Team Handoff idempotency conflict");
    return { handoff: mapHandoff(existing.rows[0]), created: false };
  }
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
  if (existing.rowCount) {
    if (existing.rows[0].plan_id !== planId || existing.rows[0].task_id !== taskId || existing.rows[0].return_hash !== returnHash || existing.rows[0].status !== status) throw new Error("Team Return idempotency conflict");
    return { returnRecord: mapReturn(existing.rows[0]), created: false };
  }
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
  if (existing.rowCount) {
    if (existing.rows[0].plan_id !== planId || existing.rows[0].event_type !== eventType || existing.rows[0].payload_hash !== payloadHash) throw new Error("Team Event idempotency conflict");
    return mapEvent(existing.rows[0]);
  }
  const result = await query(
    `INSERT INTO agent_team_events (id, plan_id, task_id, run_id, event_type, payload, payload_hash, created_by, idempotency_key)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9) RETURNING *`,
    [makeId("TSE"), planId, taskId, runId, eventType, JSON.stringify(payload), payloadHash, createdBy, idempotencyKey]
  );
  return mapEvent(result.rows[0]);
}

export async function createAgentTeamAttemptReceipt(input) {
  const existing = await query("SELECT * FROM agent_team_task_attempts WHERE idempotency_key = $1", [input.idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].task_id !== input.taskId || Number(existing.rows[0].attempt_number) !== Number(input.attemptNumber) || existing.rows[0].receipt_hash !== input.receiptHash) throw new Error("Team Attempt idempotency conflict");
    return { attempt: mapAttempt(existing.rows[0]), created: false };
  }
  const result = await query(`INSERT INTO agent_team_task_attempts (id, plan_id, task_id, run_id, attempt_number, status, strategy_hash, objective_hash, context_manifest_id, return_id, sandbox_ids, tool_invocation_ids, worker_invocation_ids, error_code, receipt_hash, idempotency_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb,$13::jsonb,$14,$15,$16) RETURNING *`, [makeId("TSA"), input.planId, input.taskId, input.runId, input.attemptNumber, input.status, input.strategyHash, input.objectiveHash, input.contextManifestId || null, input.returnId, JSON.stringify(input.sandboxIds || []), JSON.stringify(input.toolInvocationIds || []), JSON.stringify(input.workerInvocationIds || []), input.errorCode || null, input.receiptHash, input.idempotencyKey]);
  return { attempt: mapAttempt(result.rows[0]), created: true };
}

export async function createAgentTeamMergeVerification(input) {
  const existing = await query("SELECT * FROM agent_team_merge_verifications WHERE idempotency_key = $1", [input.idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].plan_id !== input.planId || existing.rows[0].verification_hash !== input.verificationHash) throw new Error("Team Merge Verification idempotency conflict");
    return { verification: mapMergeVerification(existing.rows[0]), created: false };
  }
  const sameMerge = await query("SELECT * FROM agent_team_merge_verifications WHERE plan_id = $1 AND merge_hash = $2 AND verification_hash = $3", [input.planId, input.mergeHash, input.verificationHash]);
  if (sameMerge.rowCount) {
    return { verification: mapMergeVerification(sameMerge.rows[0]), created: false };
  }
  const result = await query(`INSERT INTO agent_team_merge_verifications (id, plan_id, run_id, merge_hash, return_ids, verifier_version, status, classification, findings, gates, verification_hash, idempotency_key) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9::jsonb,$10::jsonb,$11,$12) RETURNING *`, [makeId("TMV"), input.planId, input.runId, input.mergeHash, JSON.stringify(input.returnIds), input.verifierVersion, input.status, input.classification, JSON.stringify(input.findings), JSON.stringify(input.gates), input.verificationHash, input.idempotencyKey]);
  return { verification: mapMergeVerification(result.rows[0]), created: true };
}

export async function createAgentTeamCancellationRequest(input) {
  const requestHash = hash({ planId: input.planId, runId: input.runId, reason: input.reason, researcherConfirmed: true });
  const existing = await query("SELECT * FROM agent_team_cancellation_requests WHERE idempotency_key = $1", [input.idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].plan_id !== input.planId || existing.rows[0].request_hash !== requestHash) throw new Error("Team Cancellation idempotency conflict");
    return { cancellation: mapCancellation(existing.rows[0]), created: false };
  }
  const result = await query("INSERT INTO agent_team_cancellation_requests (id, plan_id, run_id, reason, researcher_confirmed, request_hash, idempotency_key) VALUES ($1,$2,$3,$4,TRUE,$5,$6) RETURNING *", [makeId("TCR"), input.planId, input.runId, input.reason, requestHash, input.idempotencyKey]);
  return { cancellation: mapCancellation(result.rows[0]), created: true };
}

export async function createAgentTeamRetryDecision(input) {
  const decisionHash = hash({ planId: input.planId, taskId: input.taskId, runId: input.runId, previousReturnId: input.previousReturnId, attemptNumber: input.attemptNumber, changedStrategy: input.changedStrategy, revisedObjective: input.revisedObjective || null, reason: input.reason, researcherConfirmed: true });
  const existing = await query("SELECT * FROM agent_team_retry_decisions WHERE idempotency_key = $1", [input.idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].task_id !== input.taskId || existing.rows[0].decision_hash !== decisionHash) throw new Error("Team Retry idempotency conflict");
    return { decision: mapRetry(existing.rows[0]), created: false };
  }
  const result = await query("INSERT INTO agent_team_retry_decisions (id, plan_id, task_id, run_id, previous_return_id, attempt_number, changed_strategy, revised_objective, reason, researcher_confirmed, decision_hash, idempotency_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE,$10,$11) RETURNING *", [makeId("TRD"), input.planId, input.taskId, input.runId, input.previousReturnId, input.attemptNumber, input.changedStrategy, input.revisedObjective || null, input.reason, decisionHash, input.idempotencyKey]);
  return { decision: mapRetry(result.rows[0]), created: true };
}
