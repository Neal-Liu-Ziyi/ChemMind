import crypto from "node:crypto";
import { query, withTransaction } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value ? new Date(value).toISOString() : null;

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  }
  return value;
}

function sha256(value) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;
}

function mapJob(row, { includeLease = false } = {}) {
  return {
    id: row.id,
    runId: row.run_id,
    recoveryAttemptId: row.recovery_attempt_id,
    checkpointId: row.checkpoint_id,
    parentJobId: row.parent_job_id,
    resumptionNumber: Number(row.resumption_number || 0),
    action: row.action,
    status: row.status,
    priority: Number(row.priority),
    dueAt: iso(row.due_at),
    payload: includeLease ? row.payload : undefined,
    idempotencyKey: includeLease ? row.idempotency_key : undefined,
    attemptCount: Number(row.attempt_count),
    maxAttempts: Number(row.max_attempts),
    leaseOwner: includeLease ? row.lease_owner : null,
    leaseToken: includeLease ? row.lease_token : undefined,
    leaseExpiresAt: iso(row.lease_expires_at),
    heartbeatAt: iso(row.heartbeat_at),
    lastError: row.last_error,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    completedAt: iso(row.completed_at)
  };
}

function mapCheckpoint(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    stepId: row.step_id,
    recoveryAttemptId: row.recovery_attempt_id,
    checkpointType: row.checkpoint_type,
    runStateVersion: Number(row.run_state_version),
    runStatus: row.run_status,
    workflowProtocolId: row.workflow_protocol_id,
    workflowProtocolVersion: Number(row.workflow_protocol_version),
    contextManifestId: row.context_manifest_id,
    completedActions: row.completed_actions,
    outputArtifactIds: row.output_artifact_ids,
    sourceSpanIds: row.source_span_ids,
    toolInvocationIds: row.tool_invocation_ids,
    unresolvedBlockers: row.unresolved_blockers,
    nextGoal: row.next_goal,
    preservationContractVersion: row.preservation_contract_version,
    checkpointHash: row.checkpoint_hash,
    createdBy: row.created_by,
    createdAt: iso(row.created_at)
  };
}

function mapResolution(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    projectId: row.project_id,
    runId: row.run_id,
    deadLetterJobId: row.dead_letter_job_id,
    checkpointId: row.checkpoint_id,
    replacementJobId: row.replacement_job_id,
    expectedRunStateVersion: Number(row.expected_run_state_version),
    reason: row.reason,
    status: row.status,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    createdAt: iso(row.created_at)
  };
}

function mapEvent(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    jobId: row.job_id,
    runId: row.run_id,
    eventType: row.event_type,
    fromStatus: row.from_status,
    toStatus: row.to_status,
    workerId: row.worker_id,
    attemptNumber: Number(row.attempt_number),
    reasonCode: row.reason_code,
    payload: row.payload,
    createdAt: iso(row.created_at)
  };
}

async function insertEvent(client, job, { eventType, fromStatus, toStatus, workerId = null, reasonCode, payload = {}, now = new Date() }) {
  await client.query(
    `INSERT INTO agent_recovery_job_events (
      id, job_id, run_id, event_type, from_status, to_status,
      worker_id, attempt_number, reason_code, payload, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11)`,
    [makeId("RJE"), job.id, job.run_id, eventType, fromStatus, toStatus,
      workerId, Number(job.attempt_count || 0), reasonCode, JSON.stringify(payload), now]
  );
}

export async function createRecoveryCheckpointWithClient(client, {
  run,
  attribution,
  recoveryAttemptId,
  resumePayload,
  nextGoal
}) {
  const stepId = attribution.step_id || null;
  const events = await client.query(
    `SELECT id, step_id, event_type FROM agent_session_events
     WHERE run_id = $1 AND event_type IN (
       'step-completed', 'tool-result-recorded', 'verification-completed',
       'artifact-created', 'approval-approved', 'evidence-draft-created',
       'research-draft-created'
     ) ORDER BY sequence LIMIT 500`,
    [run.id]
  );
  const artifacts = await client.query(
    `SELECT artifact.id, version.source_span_ids
     FROM agent_artifacts artifact
     JOIN agent_artifact_versions version
       ON version.artifact_id = artifact.id AND version.version = artifact.current_version
     WHERE artifact.run_id = $1 ORDER BY artifact.created_at, artifact.id`,
    [run.id]
  );
  const invocations = await client.query(
    `SELECT id FROM agent_tool_invocations
     WHERE run_id = $1 ORDER BY sequence`,
    [run.id]
  );
  const manifests = await client.query(
    `SELECT id, source_span_ids FROM agent_context_manifests
     WHERE run_id = $1 ORDER BY created_at DESC, id DESC`,
    [run.id]
  );
  const completedActions = events.rows.map((event) => ({
    eventId: event.id,
    stepId: event.step_id,
    eventType: event.event_type
  }));
  const outputArtifactIds = artifacts.rows.map((artifact) => artifact.id);
  const sourceSpanIds = [...new Set([
    ...artifacts.rows.flatMap((artifact) => artifact.source_span_ids || []),
    ...manifests.rows.flatMap((manifest) => manifest.source_span_ids || [])
  ])].sort();
  const toolInvocationIds = invocations.rows.map((invocation) => invocation.id);
  const unresolvedBlockers = [{
    attributionId: attribution.id,
    failureType: attribution.failure_type,
    reasonCodes: attribution.reason_codes,
    observed: attribution.observed,
    expected: attribution.expected
  }];
  const checkpoint = {
    runId: run.id,
    stepId,
    recoveryAttemptId,
    checkpointType: "recovery-boundary",
    runStateVersion: run.stateVersion + 1,
    runStatus: "planned",
    workflowProtocolId: run.workflowProtocolId,
    workflowProtocolVersion: run.workflowProtocolVersion,
    contextManifestId: manifests.rows[0]?.id || null,
    completedActions,
    outputArtifactIds,
    sourceSpanIds,
    toolInvocationIds,
    unresolvedBlockers,
    nextGoal,
    resumePayload,
    preservationContractVersion: "recovery-checkpoint-preserve-v1"
  };
  const id = makeId("CHK");
  const checkpointHash = sha256(checkpoint);
  const inserted = await client.query(
    `INSERT INTO agent_step_checkpoints (
      id, run_id, step_id, recovery_attempt_id, checkpoint_type,
      run_state_version, run_status, workflow_protocol_id, workflow_protocol_version,
      context_manifest_id, completed_actions, output_artifact_ids, source_span_ids,
      tool_invocation_ids, unresolved_blockers, next_goal, resume_payload,
      preservation_contract_version, checkpoint_hash
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
      $11::jsonb, $12::jsonb, $13::jsonb, $14::jsonb, $15::jsonb,
      $16, $17::jsonb, $18, $19) RETURNING *`,
    [
      id, checkpoint.runId, checkpoint.stepId, checkpoint.recoveryAttemptId,
      checkpoint.checkpointType, checkpoint.runStateVersion, checkpoint.runStatus,
      checkpoint.workflowProtocolId, checkpoint.workflowProtocolVersion,
      checkpoint.contextManifestId, JSON.stringify(checkpoint.completedActions),
      JSON.stringify(checkpoint.outputArtifactIds), JSON.stringify(checkpoint.sourceSpanIds),
      JSON.stringify(checkpoint.toolInvocationIds), JSON.stringify(checkpoint.unresolvedBlockers),
      checkpoint.nextGoal, JSON.stringify(checkpoint.resumePayload),
      checkpoint.preservationContractVersion, checkpointHash
    ]
  );
  await client.query(
    `INSERT INTO agent_session_events (id, run_id, step_id, event_type, actor_type, payload)
     VALUES ($1, $2, $3, 'checkpoint-created', 'harness', $4::jsonb)`,
    [makeId("ASE"), run.id, stepId, JSON.stringify({ checkpointId: id, recoveryAttemptId, checkpointHash, nextGoal })]
  );
  return mapCheckpoint(inserted.rows[0]);
}

export async function scheduleRecoveryJobWithClient(client, {
  runId,
  recoveryAttemptId,
  checkpointId,
  dueAt,
  payload,
  priority = 100,
  maxAttempts = 3,
  idempotencyKey = `retry-provider:${runId}:${recoveryAttemptId}`,
  parentJobId = null,
  resumptionNumber = 0,
  reasonCode = "RESEARCHER_ACCEPTED_PROVIDER_RECOVERY"
}) {
  if (!checkpointId) throw new Error("Recovery Job requires an immutable Step Checkpoint");
  const id = makeId("RJB");
  const inserted = await client.query(
    `INSERT INTO agent_recovery_jobs (
      id, run_id, recovery_attempt_id, action, status, priority, due_at,
      payload, idempotency_key, attempt_count, max_attempts,
      checkpoint_id, parent_job_id, resumption_number
    ) VALUES ($1, $2, $3, 'retry-provider', 'pending', $4, $5,
      $6::jsonb, $7, 0, $8, $9, $10, $11)
    ON CONFLICT (idempotency_key) DO NOTHING
    RETURNING *`,
    [id, runId, recoveryAttemptId, priority, dueAt, JSON.stringify(payload), idempotencyKey, maxAttempts, checkpointId, parentJobId, resumptionNumber]
  );
  const result = inserted.rowCount ? inserted : await client.query(
    "SELECT * FROM agent_recovery_jobs WHERE idempotency_key = $1",
    [idempotencyKey]
  );
  if (inserted.rowCount) {
    await insertEvent(client, result.rows[0], {
      eventType: "scheduled",
      fromStatus: null,
      toStatus: "pending",
      reasonCode,
      payload: { dueAt: iso(dueAt), checkpointId, parentJobId, resumptionNumber }
    });
  }
  return mapJob(result.rows[0]);
}

async function recoverExpiredLeases(client, now) {
  const expired = await client.query(
    `SELECT * FROM agent_recovery_jobs
     WHERE status IN ('leased', 'running') AND lease_expires_at <= $1
     ORDER BY lease_expires_at FOR UPDATE SKIP LOCKED`,
    [now]
  );
  for (const job of expired.rows) {
    const deadLetter = Number(job.attempt_count) >= Number(job.max_attempts);
    const nextStatus = deadLetter ? "dead-letter" : "pending";
    await client.query(
      `UPDATE agent_recovery_jobs SET status = $2::text, due_at = $3::timestamptz,
        lease_token = NULL, lease_owner = NULL, lease_expires_at = NULL,
        heartbeat_at = NULL, updated_at = $3::timestamptz,
        completed_at = CASE WHEN $2::text = 'dead-letter' THEN $3::timestamptz ELSE NULL END
       WHERE id = $1`,
      [job.id, nextStatus, now]
    );
    await insertEvent(client, job, {
      eventType: deadLetter ? "dead-letter" : "lease-expired",
      fromStatus: job.status,
      toStatus: nextStatus,
      workerId: job.lease_owner,
      reasonCode: deadLetter ? "RECOVERY_JOB_ATTEMPTS_EXHAUSTED" : "RECOVERY_JOB_LEASE_EXPIRED",
      now
    });
  }
}

export async function leaseDueRecoveryJob({ workerId, leaseSeconds = 30, now = new Date() }) {
  let leased = null;
  await withTransaction(async (client) => {
    await recoverExpiredLeases(client, now);
    const selected = await client.query(
      `SELECT * FROM agent_recovery_jobs
       WHERE status = 'pending' AND due_at <= $1
       ORDER BY priority DESC, due_at, created_at
       FOR UPDATE SKIP LOCKED LIMIT 1`,
      [now]
    );
    if (!selected.rowCount) return;
    const job = selected.rows[0];
    const leaseToken = crypto.randomUUID();
    const leaseExpiresAt = new Date(new Date(now).getTime() + leaseSeconds * 1000);
    const updated = await client.query(
      `UPDATE agent_recovery_jobs SET status = 'leased', attempt_count = attempt_count + 1,
        lease_token = $2, lease_owner = $3, lease_expires_at = $4,
        heartbeat_at = $5, updated_at = $5
       WHERE id = $1 AND status = 'pending' RETURNING *`,
      [job.id, leaseToken, workerId, leaseExpiresAt, now]
    );
    if (!updated.rowCount) return;
    await insertEvent(client, updated.rows[0], {
      eventType: "leased",
      fromStatus: "pending",
      toStatus: "leased",
      workerId,
      reasonCode: "RECOVERY_JOB_LEASE_ACQUIRED",
      payload: { leaseExpiresAt: leaseExpiresAt.toISOString() },
      now
    });
    leased = mapJob(updated.rows[0], { includeLease: true });
  });
  return leased;
}

async function updateLeasedJob({ jobId, leaseToken, workerId, expectedStatuses, nextStatus, eventType, reasonCode, payload = {}, now = new Date(), dueAt = null, lastError = null, completed = false, decrementAttempt = false }) {
  let result;
  await withTransaction(async (client) => {
    const locked = await client.query("SELECT * FROM agent_recovery_jobs WHERE id = $1 FOR UPDATE", [jobId]);
    if (!locked.rowCount) throw new Error("Recovery Job not found");
    const job = locked.rows[0];
    if (!expectedStatuses.includes(job.status) || job.lease_token !== leaseToken || job.lease_owner !== workerId) {
      const error = new Error("Recovery Job lease is not owned by this Worker");
      error.code = "RECOVERY_JOB_LEASE_MISMATCH";
      throw error;
    }
    const updated = await client.query(
      `UPDATE agent_recovery_jobs SET status = $2,
        due_at = COALESCE($3, due_at), last_error = $4::jsonb,
        attempt_count = GREATEST(0, attempt_count - CASE WHEN $8::boolean THEN 1 ELSE 0 END),
        lease_token = CASE WHEN $5 THEN NULL ELSE lease_token END,
        lease_owner = CASE WHEN $5 THEN NULL ELSE lease_owner END,
        lease_expires_at = CASE WHEN $5 THEN NULL ELSE lease_expires_at END,
        heartbeat_at = CASE WHEN $5 THEN NULL ELSE heartbeat_at END,
        updated_at = $6, completed_at = CASE WHEN $7 THEN $6 ELSE completed_at END
       WHERE id = $1 RETURNING *`,
      [jobId, nextStatus, dueAt, lastError ? JSON.stringify(lastError) : null,
        ["pending", "completed", "failed", "cancelled", "dead-letter"].includes(nextStatus), now, completed, decrementAttempt]
    );
    await insertEvent(client, updated.rows[0], {
      eventType,
      fromStatus: job.status,
      toStatus: nextStatus,
      workerId,
      reasonCode,
      payload,
      now
    });
    result = mapJob(updated.rows[0], { includeLease: ["leased", "running"].includes(nextStatus) });
  });
  return result;
}

export function startRecoveryJob(job, now = new Date()) {
  return updateLeasedJob({
    jobId: job.id, leaseToken: job.leaseToken, workerId: job.leaseOwner,
    expectedStatuses: ["leased"], nextStatus: "running", eventType: "started",
    reasonCode: "RECOVERY_JOB_EXECUTION_STARTED", now
  });
}

export async function heartbeatRecoveryJob(job, leaseSeconds = 30, now = new Date()) {
  const leaseExpiresAt = new Date(new Date(now).getTime() + leaseSeconds * 1000);
  let result;
  await withTransaction(async (client) => {
    const updated = await client.query(
      `UPDATE agent_recovery_jobs SET heartbeat_at = $4, lease_expires_at = $5,
        updated_at = $4 WHERE id = $1 AND lease_token = $2 AND lease_owner = $3
        AND status IN ('leased', 'running') RETURNING *`,
      [job.id, job.leaseToken, job.leaseOwner, now, leaseExpiresAt]
    );
    if (!updated.rowCount) throw new Error("Recovery Job heartbeat lost its lease");
    await insertEvent(client, updated.rows[0], {
      eventType: "heartbeat", fromStatus: updated.rows[0].status,
      toStatus: updated.rows[0].status, workerId: job.leaseOwner,
      reasonCode: "RECOVERY_JOB_HEARTBEAT", now
    });
    result = mapJob(updated.rows[0], { includeLease: true });
  });
  return result;
}

export function completeRecoveryJob(job, payload = {}, now = new Date()) {
  return updateLeasedJob({
    jobId: job.id, leaseToken: job.leaseToken, workerId: job.leaseOwner,
    expectedStatuses: ["running"], nextStatus: "completed", eventType: "completed",
    reasonCode: "RECOVERY_JOB_COMPLETED", payload, now, completed: true
  });
}

export function deferRecoveryJob(job, dueAt, reasonCode, payload = {}, now = new Date()) {
  return updateLeasedJob({
    jobId: job.id, leaseToken: job.leaseToken, workerId: job.leaseOwner,
    expectedStatuses: ["leased", "running"], nextStatus: "pending",
    eventType: "circuit-deferred", reasonCode, payload, dueAt, now, decrementAttempt: true
  });
}

export function failRecoveryJob(job, error, { retryAt = null, retryable = false } = {}, now = new Date()) {
  const exhausted = job.attemptCount >= job.maxAttempts;
  const nextStatus = retryable && !exhausted ? "pending" : "dead-letter";
  return updateLeasedJob({
    jobId: job.id, leaseToken: job.leaseToken, workerId: job.leaseOwner,
    expectedStatuses: ["leased", "running"], nextStatus,
    eventType: nextStatus === "dead-letter" ? "dead-letter" : "failed",
    reasonCode: exhausted ? "RECOVERY_JOB_ATTEMPTS_EXHAUSTED" : error.code || "RECOVERY_JOB_FAILED",
    payload: { message: error.message }, dueAt: retryAt, lastError: { code: error.code || "RECOVERY_JOB_FAILED", message: error.message },
    now, completed: nextStatus !== "pending"
  });
}

export async function cancelRecoveryJob(projectId, jobId, reason, now = new Date()) {
  let cancelled;
  await withTransaction(async (client) => {
    const locked = await client.query(
      `SELECT job.* FROM agent_recovery_jobs job
       JOIN agent_runs run ON run.id = job.run_id
       WHERE job.id = $1 AND run.project_id = $2 FOR UPDATE OF job`,
      [jobId, projectId]
    );
    if (!locked.rowCount || !["pending", "leased", "running"].includes(locked.rows[0].status)) {
      throw new Error("Recovery Job is not cancellable");
    }
    const result = await client.query(
      `UPDATE agent_recovery_jobs SET status = 'cancelled', lease_token = NULL,
        lease_owner = NULL, lease_expires_at = NULL, heartbeat_at = NULL,
        last_error = $2::jsonb, updated_at = $3, completed_at = $3
       WHERE id = $1 RETURNING *`,
      [jobId, JSON.stringify({ code: "RECOVERY_JOB_CANCELLED", message: reason }), now]
    );
    await insertEvent(client, result.rows[0], {
      eventType: "cancelled", fromStatus: locked.rows[0].status, toStatus: "cancelled",
      reasonCode: "RESEARCHER_CANCELLED_RECOVERY_JOB", payload: { reason }, now
    });
    cancelled = mapJob(result.rows[0]);
  });
  return cancelled;
}

export async function requeueDeadLetterJob({
  projectId,
  jobId,
  checkpointId,
  expectedRunStateVersion,
  reason,
  now = new Date()
}) {
  let replacement;
  await withTransaction(async (client) => {
    const locked = await client.query(
      `SELECT job.*, run.project_id, run.status AS run_status,
        run.state_version, run.workflow_protocol_id, run.workflow_protocol_version,
        checkpoint.run_state_version AS checkpoint_run_state_version,
        checkpoint.workflow_protocol_id AS checkpoint_workflow_protocol_id,
        checkpoint.workflow_protocol_version AS checkpoint_workflow_protocol_version,
        checkpoint.resume_payload
       FROM agent_recovery_jobs job
       JOIN agent_runs run ON run.id = job.run_id
       JOIN agent_step_checkpoints checkpoint ON checkpoint.id = job.checkpoint_id
       WHERE job.id = $1 AND run.project_id = $2
       FOR UPDATE OF job, run`,
      [jobId, projectId]
    );
    if (!locked.rowCount) throw new Error("Dead-letter Recovery Job was not found in this Project");
    const job = locked.rows[0];
    if (job.status !== "dead-letter") throw new Error("Only a dead-letter Recovery Job can be requeued");
    if (job.checkpoint_id !== checkpointId) throw new Error("Dead-letter requeue must target the Job's exact Checkpoint");
    if (Number(job.resumption_number) >= 1) throw new Error("The one-time dead-letter requeue budget is exhausted");
    if (job.run_status !== "planned") {
      throw new Error("Run state changed after the Checkpoint; use current Failure Attribution instead of requeueing stale state");
    }
    if (Number(job.state_version) !== expectedRunStateVersion
        || Number(job.checkpoint_run_state_version) !== expectedRunStateVersion) {
      throw new Error("Run state version no longer matches the selected Checkpoint");
    }
    if (job.workflow_protocol_id !== job.checkpoint_workflow_protocol_id
        || Number(job.workflow_protocol_version) !== Number(job.checkpoint_workflow_protocol_version)) {
      throw new Error("Workflow Protocol changed after the Checkpoint");
    }
    const latestRecovery = await client.query(
      "SELECT id FROM agent_recovery_attempts WHERE run_id = $1 ORDER BY sequence DESC LIMIT 1",
      [job.run_id]
    );
    if (latestRecovery.rows[0]?.id !== job.recovery_attempt_id) {
      throw new Error("A newer Recovery Attempt superseded this dead-letter Job");
    }
    const existing = await client.query(
      "SELECT id FROM agent_dead_letter_resolutions WHERE dead_letter_job_id = $1",
      [jobId]
    );
    if (existing.rowCount) throw new Error("Dead-letter Recovery Job was already resolved");

    replacement = await scheduleRecoveryJobWithClient(client, {
      runId: job.run_id,
      recoveryAttemptId: job.recovery_attempt_id,
      checkpointId,
      dueAt: now,
      payload: job.resume_payload,
      priority: Number(job.priority),
      maxAttempts: 1,
      idempotencyKey: `dlq-resume:${job.id}:${checkpointId}:1`,
      parentJobId: job.id,
      resumptionNumber: 1,
      reasonCode: "RESEARCHER_REQUEUED_DEAD_LETTER"
    });
    const resolutionId = makeId("DLR");
    await client.query(
      `INSERT INTO agent_dead_letter_resolutions (
        id, project_id, run_id, dead_letter_job_id, checkpoint_id,
        replacement_job_id, expected_run_state_version, reason, status,
        researcher_confirmed
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'requeued', TRUE)`,
      [resolutionId, projectId, job.run_id, job.id, checkpointId, replacement.id, expectedRunStateVersion, reason]
    );
    await insertEvent(client, job, {
      eventType: "requeued",
      fromStatus: "dead-letter",
      toStatus: "dead-letter",
      reasonCode: "RESEARCHER_REQUEUED_FROM_CHECKPOINT",
      payload: { resolutionId, checkpointId, replacementJobId: replacement.id, reason },
      now
    });
    await client.query(
      `INSERT INTO agent_session_events (id, run_id, step_id, event_type, actor_type, payload)
       SELECT $1, checkpoint.run_id, checkpoint.step_id, 'checkpoint-resumed', 'researcher', $2::jsonb
       FROM agent_step_checkpoints checkpoint WHERE checkpoint.id = $3`,
      [makeId("ASE"), JSON.stringify({ resolutionId, checkpointId, deadLetterJobId: job.id, replacementJobId: replacement.id, reason }), checkpointId]
    );
  });
  return replacement;
}

export async function listRecoveryJobs({ projectId = null, runId = null, limit = 100 } = {}) {
  const jobs = runId
    ? await query("SELECT * FROM agent_recovery_jobs WHERE run_id = $1 ORDER BY created_at DESC LIMIT $2", [runId, limit])
    : projectId
      ? await query(
          `SELECT job.* FROM agent_recovery_jobs job
           JOIN agent_runs run ON run.id = job.run_id
           WHERE run.project_id = $1 ORDER BY job.created_at DESC LIMIT $2`,
          [projectId, limit]
        )
      : await query("SELECT * FROM agent_recovery_jobs ORDER BY created_at DESC LIMIT $1", [limit]);
  const ids = jobs.rows.map((row) => row.id);
  const events = ids.length
    ? await query("SELECT * FROM agent_recovery_job_events WHERE job_id = ANY($1::text[]) ORDER BY sequence DESC", [ids])
    : { rows: [] };
  const checkpointIds = [...new Set(jobs.rows.map((row) => row.checkpoint_id).filter(Boolean))];
  const checkpoints = checkpointIds.length
    ? await query("SELECT * FROM agent_step_checkpoints WHERE id = ANY($1::text[]) ORDER BY sequence DESC", [checkpointIds])
    : { rows: [] };
  const resolutions = ids.length
    ? await query(
        `SELECT * FROM agent_dead_letter_resolutions
         WHERE dead_letter_job_id = ANY($1::text[]) OR replacement_job_id = ANY($1::text[])
         ORDER BY sequence DESC`,
        [ids]
      )
    : { rows: [] };
  return {
    jobs: jobs.rows.map((row) => mapJob(row)),
    events: events.rows.map(mapEvent),
    checkpoints: checkpoints.rows.map(mapCheckpoint),
    resolutions: resolutions.rows.map(mapResolution)
  };
}

export async function verifyRecoveryJobDispatch({ jobId, runId, leaseToken, workerId }) {
  const result = await query(
    `SELECT * FROM agent_recovery_jobs
     WHERE id = $1 AND run_id = $2 AND lease_token = $3 AND lease_owner = $4
       AND status = 'running' AND lease_expires_at > NOW()`,
    [jobId, runId, leaseToken, workerId]
  );
  if (!result.rowCount) {
    const error = new Error("Recovery Job dispatch does not hold a valid running lease");
    error.code = "RECOVERY_JOB_LEASE_MISMATCH";
    throw error;
  }
  return mapJob(result.rows[0], { includeLease: true });
}
