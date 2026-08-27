import crypto from "node:crypto";
import { query, withTransaction } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value ? new Date(value).toISOString() : null;

function mapJob(row, { includeLease = false } = {}) {
  return {
    id: row.id,
    runId: row.run_id,
    recoveryAttemptId: row.recovery_attempt_id,
    action: row.action,
    status: row.status,
    priority: Number(row.priority),
    dueAt: iso(row.due_at),
    payload: row.payload,
    idempotencyKey: row.idempotency_key,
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

export async function scheduleRecoveryJobWithClient(client, { runId, recoveryAttemptId, dueAt, payload, priority = 100, maxAttempts = 3 }) {
  const id = makeId("RJB");
  const idempotencyKey = `retry-provider:${runId}:${recoveryAttemptId}`;
  const inserted = await client.query(
    `INSERT INTO agent_recovery_jobs (
      id, run_id, recovery_attempt_id, action, status, priority, due_at,
      payload, idempotency_key, attempt_count, max_attempts
    ) VALUES ($1, $2, $3, 'retry-provider', 'pending', $4, $5,
      $6::jsonb, $7, 0, $8)
    ON CONFLICT (idempotency_key) DO NOTHING
    RETURNING *`,
    [id, runId, recoveryAttemptId, priority, dueAt, JSON.stringify(payload), idempotencyKey, maxAttempts]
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
      reasonCode: "RESEARCHER_ACCEPTED_PROVIDER_RECOVERY",
      payload: { dueAt: iso(dueAt) }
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
  return { jobs: jobs.rows.map((row) => mapJob(row)), events: events.rows.map(mapEvent) };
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
