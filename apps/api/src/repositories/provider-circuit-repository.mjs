import crypto from "node:crypto";
import {
  acquireProviderCircuitPermit,
  completeProviderCircuitRequest,
  initialProviderCircuitState
} from "@auto-r/agent";
import { query, withTransaction } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value ? new Date(value).toISOString() : null;

function mapPolicy(row) {
  return { policyId: row.policy_id, version: Number(row.version), ...row.policy };
}

function mapState(row) {
  return {
    providerKey: row.provider_key,
    providerLabel: row.provider_label,
    policyId: row.policy_id,
    policyVersion: Number(row.policy_version),
    state: row.state,
    consecutiveFailures: Number(row.consecutive_failures),
    openCount: Number(row.open_count),
    activeRequests: Number(row.active_requests),
    halfOpenInFlight: Number(row.half_open_in_flight),
    openedAt: iso(row.opened_at),
    nextProbeAt: iso(row.next_probe_at),
    lastFailureAt: iso(row.last_failure_at),
    lastSuccessAt: iso(row.last_success_at),
    stateVersion: Number(row.state_version),
    updatedAt: iso(row.updated_at)
  };
}

function mapEvent(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    providerKey: row.provider_key,
    runId: row.run_id,
    stepId: row.step_id,
    contextManifestId: row.context_manifest_id,
    eventType: row.event_type,
    stateBefore: row.state_before,
    stateAfter: row.state_after,
    decision: row.decision,
    reasonCode: row.reason_code,
    statusCode: row.status_code,
    errorCode: row.error_code,
    latencyMs: row.latency_ms,
    retryAt: iso(row.retry_at),
    details: row.details,
    createdAt: iso(row.created_at)
  };
}

async function activePolicy(client) {
  const result = await client.query(
    "SELECT * FROM provider_circuit_policies WHERE status = 'active' ORDER BY version DESC LIMIT 1"
  );
  if (!result.rowCount) throw new Error("Provider Circuit policy is unavailable");
  return mapPolicy(result.rows[0]);
}

async function ensureState(client, providerKey, providerLabel, policy, now) {
  const initial = initialProviderCircuitState(providerKey, now);
  await client.query(
    `INSERT INTO provider_circuit_states (
      provider_key, provider_label, policy_id, policy_version, state,
      consecutive_failures, open_count, active_requests, half_open_in_flight,
      opened_at, next_probe_at, last_failure_at, last_success_at,
      state_version, updated_at
    ) VALUES ($1, $2, $3, $4, $5, 0, 0, 0, 0, NULL, NULL, NULL, NULL, 1, $6)
    ON CONFLICT (provider_key) DO NOTHING`,
    [providerKey, providerLabel, policy.policyId, policy.version, initial.state, now]
  );
}

async function updateState(client, state) {
  await client.query(
    `UPDATE provider_circuit_states SET
      state = $2, consecutive_failures = $3, open_count = $4,
      active_requests = $5, half_open_in_flight = $6, opened_at = $7,
      next_probe_at = $8, last_failure_at = $9, last_success_at = $10,
      state_version = $11, updated_at = $12
     WHERE provider_key = $1`,
    [
      state.providerKey, state.state, state.consecutiveFailures, state.openCount,
      state.activeRequests, state.halfOpenInFlight, state.openedAt, state.nextProbeAt,
      state.lastFailureAt, state.lastSuccessAt, state.stateVersion, state.updatedAt
    ]
  );
}

async function insertEvent(client, binding, event) {
  await client.query(
    `INSERT INTO provider_health_events (
      id, provider_key, run_id, step_id, context_manifest_id, event_type,
      state_before, state_after, decision, reason_code, status_code,
      error_code, latency_ms, retry_at, details, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::jsonb, $16)`,
    [
      makeId("PHE"), binding.providerKey, binding.runId || null, binding.stepId || null,
      binding.contextManifestId || null, event.eventType, event.stateBefore,
      event.stateAfter, event.decision, event.reasonCode, event.statusCode || null,
      event.errorCode || null, event.latencyMs ?? null, event.retryAt || null,
      JSON.stringify(event.details || {}), event.createdAt
    ]
  );
}

export async function acquireProviderRequest(binding, now = new Date()) {
  let permit;
  await withTransaction(async (client) => {
    const policy = await activePolicy(client);
    await ensureState(client, binding.providerKey, binding.providerLabel, policy, now);
    const locked = await client.query("SELECT * FROM provider_circuit_states WHERE provider_key = $1 FOR UPDATE", [binding.providerKey]);
    const before = mapState(locked.rows[0]);
    const decision = acquireProviderCircuitPermit({ state: before, policy, now });
    if (decision.allowed) await updateState(client, decision.state);
    await insertEvent(client, binding, {
      eventType: decision.allowed ? "request-allowed" : "request-blocked",
      stateBefore: before.state,
      stateAfter: decision.state.state,
      decision: decision.allowed ? "allowed" : "blocked",
      reasonCode: decision.reasonCode,
      retryAt: decision.retryAt,
      createdAt: new Date(now).toISOString(),
      details: { policyId: policy.policyId, policyVersion: policy.version }
    });
    if (decision.allowed && before.state !== decision.state.state) {
      await insertEvent(client, binding, {
        eventType: "circuit-half-open",
        stateBefore: before.state,
        stateAfter: decision.state.state,
        decision: "allowed",
        reasonCode: "PROVIDER_HALF_OPEN_PROBE",
        createdAt: new Date(now).toISOString()
      });
    }
    permit = {
      allowed: decision.allowed,
      reasonCode: decision.reasonCode,
      retryAt: decision.retryAt,
      providerKey: binding.providerKey,
      providerLabel: binding.providerLabel,
      startedAt: new Date(now).toISOString(),
      stateVersion: decision.state.stateVersion,
      policy
    };
  });
  return permit;
}

export async function completeProviderRequest(binding, permit, result, now = new Date()) {
  let nextState;
  await withTransaction(async (client) => {
    const policy = await activePolicy(client);
    const locked = await client.query("SELECT * FROM provider_circuit_states WHERE provider_key = $1 FOR UPDATE", [permit.providerKey]);
    const before = mapState(locked.rows[0]);
    const completed = completeProviderCircuitRequest({
      state: before,
      policy,
      outcome: result.outcome,
      now,
      retryAfterSeconds: result.retryAfterSeconds || 0
    });
    await updateState(client, completed);
    const latencyMs = Math.max(0, new Date(now).getTime() - new Date(permit.startedAt).getTime());
    const eventType = result.outcome === "success" ? "request-succeeded"
      : result.outcome === "transient-failure" ? "request-failed" : "request-released";
    await insertEvent(client, binding, {
      eventType,
      stateBefore: before.state,
      stateAfter: completed.state,
      decision: result.outcome === "success" ? "succeeded" : result.outcome === "transient-failure" ? "failed" : "released",
      reasonCode: result.reasonCode,
      statusCode: result.statusCode,
      errorCode: result.errorCode,
      latencyMs,
      retryAt: completed.nextProbeAt,
      createdAt: new Date(now).toISOString(),
      details: result.details || {}
    });
    if (before.state !== completed.state) {
      await insertEvent(client, binding, {
        eventType: completed.state === "open" ? "circuit-opened" : "circuit-closed",
        stateBefore: before.state,
        stateAfter: completed.state,
        decision: result.outcome === "success" ? "succeeded" : "failed",
        reasonCode: completed.state === "open" ? "PROVIDER_FAILURE_THRESHOLD" : "PROVIDER_HEALTH_RESTORED",
        retryAt: completed.nextProbeAt,
        createdAt: new Date(now).toISOString()
      });
    }
    nextState = completed;
  });
  return nextState;
}

export async function getProviderCircuitStatus(providerKey = null) {
  const [policyResult, stateResult, eventsResult] = await Promise.all([
    query("SELECT * FROM provider_circuit_policies WHERE status = 'active' ORDER BY version DESC LIMIT 1"),
    providerKey
      ? query("SELECT * FROM provider_circuit_states WHERE provider_key = $1", [providerKey])
      : query("SELECT * FROM provider_circuit_states ORDER BY updated_at DESC"),
    providerKey
      ? query("SELECT * FROM provider_health_events WHERE provider_key = $1 ORDER BY sequence DESC LIMIT 50", [providerKey])
      : query("SELECT * FROM provider_health_events ORDER BY sequence DESC LIMIT 50")
  ]);
  return {
    policy: policyResult.rowCount ? mapPolicy(policyResult.rows[0]) : null,
    states: stateResult.rows.map(mapState),
    events: eventsResult.rows.map(mapEvent)
  };
}
