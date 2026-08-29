import crypto from "node:crypto";
import { createAgentCandidateRevisionWithClient, getAgentCandidate } from "./agent-candidate-repository.mjs";
import { query, withTransaction } from "./database.mjs";

export const CANDIDATE_ACTION_VERSION = "candidate-action-v1";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)]));
  return value;
}

const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;

function mapEvent(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    actionId: row.action_id,
    candidateId: row.candidate_id,
    candidateVersionId: row.candidate_version_id,
    findingId: row.finding_id,
    eventType: row.event_type,
    fromStatus: row.from_status,
    toStatus: row.to_status,
    result: row.result,
    resultHash: row.result_hash,
    reason: row.reason,
    actorType: row.actor_type,
    researcherConfirmed: row.researcher_confirmed,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

function mapAction(row, events = []) {
  const latest = events.at(-1) || null;
  return {
    id: row.id,
    sequence: Number(row.sequence),
    candidateId: row.candidate_id,
    candidateVersionId: row.candidate_version_id,
    findingId: row.finding_id,
    runId: row.run_id,
    projectId: row.project_id,
    actionVersion: row.action_version,
    route: row.route,
    allowedFields: row.allowed_fields,
    budget: row.budget,
    attemptNumber: Number(row.attempt_number),
    requestHash: row.request_hash,
    reasonCode: row.reason_code,
    reason: row.reason,
    status: latest?.toStatus || "unknown",
    events,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

async function getActionWithClient(client, actionId, lock = false) {
  const action = await client.query(`SELECT * FROM agent_candidate_actions WHERE id = $1${lock ? " FOR UPDATE" : ""}`, [actionId]);
  if (!action.rowCount) throw new Error("Candidate Action not found");
  const events = await client.query("SELECT * FROM agent_candidate_action_events WHERE action_id = $1 ORDER BY sequence", [actionId]);
  return mapAction(action.rows[0], events.rows.map(mapEvent));
}

export async function getCandidateAction(actionId) {
  return getActionWithClient({ query }, actionId);
}

export async function getCandidateActionByFindingId(findingId) {
  const result = await query("SELECT id FROM agent_candidate_actions WHERE finding_id = $1", [findingId]);
  return result.rowCount ? getCandidateAction(result.rows[0].id) : null;
}

export async function listRunCandidateActions(runId) {
  const actions = await query("SELECT id FROM agent_candidate_actions WHERE run_id = $1 ORDER BY sequence", [runId]);
  return Promise.all(actions.rows.map((row) => getCandidateAction(row.id)));
}

export async function createCandidateActionRecord(input) {
  let actionId;
  let created = false;
  await withTransaction(async (client) => {
    const existing = await client.query("SELECT * FROM agent_candidate_actions WHERE idempotency_key = $1 OR finding_id = $2 ORDER BY sequence LIMIT 1", [input.idempotencyKey, input.findingId]);
    if (existing.rowCount) {
      if (existing.rows[0].request_hash !== input.requestHash || existing.rows[0].finding_id !== input.findingId) throw new Error("Candidate Action idempotency conflict");
      actionId = existing.rows[0].id;
      return;
    }
    const binding = await client.query(
      `SELECT candidate.run_id, candidate.project_id, version.candidate_id,
        finding.candidate_version_id, finding.route, run.status AS run_status
       FROM agent_candidate_records candidate
       JOIN agent_runs run ON run.id = candidate.run_id
       JOIN agent_candidate_versions version ON version.id = $2 AND version.candidate_id = candidate.id
       JOIN agent_candidate_findings finding ON finding.id = $3 AND finding.candidate_id = candidate.id
       WHERE candidate.id = $1`,
      [input.candidateId, input.candidateVersionId, input.findingId]
    );
    if (!binding.rowCount || binding.rows[0].run_id !== input.runId || binding.rows[0].project_id !== input.projectId || binding.rows[0].candidate_version_id !== input.candidateVersionId || binding.rows[0].route !== input.route || ["completed", "failed", "cancelled", "unsafe-invalid"].includes(binding.rows[0].run_status)) throw new Error("Candidate Action binding is invalid");
    actionId = makeId("CANA");
    await client.query(
      `INSERT INTO agent_candidate_actions (
        id, candidate_id, candidate_version_id, finding_id, run_id, project_id,
        action_version, route, allowed_fields, budget, attempt_number,
        request_hash, reason_code, reason, created_by, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb,
        $11, $12, $13, $14, 'harness', $15)`,
      [actionId, input.candidateId, input.candidateVersionId, input.findingId,
        input.runId, input.projectId, CANDIDATE_ACTION_VERSION, input.route,
        JSON.stringify(input.allowedFields || []), JSON.stringify(input.budget || {}),
        input.attemptNumber || 0, input.requestHash, input.reasonCode, input.reason,
        input.idempotencyKey]
    );
    const initial = input.route === "revise" ? "queued"
      : input.route === "awaiting-researcher" ? "awaiting-researcher"
        : input.route === "block" ? "blocked" : "waiting-for-adapter";
    const result = { route: input.route, reasonCode: input.reasonCode, budget: input.budget || {} };
    await client.query(
      `INSERT INTO agent_candidate_action_events (
        id, action_id, candidate_id, candidate_version_id, finding_id,
        event_type, from_status, to_status, result, result_hash, reason,
        actor_type, researcher_confirmed, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, NULL, $7, $8::jsonb, $9,
        $10, 'harness', FALSE, $11)`,
      [makeId("CAAE"), actionId, input.candidateId, input.candidateVersionId,
        input.findingId, initial, initial, JSON.stringify(result), hash(result),
        input.reason, `${input.idempotencyKey}:initial`]
    );
    created = true;
  });
  return { action: await getCandidateAction(actionId), created };
}

export async function executeCandidateRevisionActionRecord(actionId, input) {
  if (input.researcherConfirmed !== true) throw new Error("Researcher confirmation is required to execute a Candidate revision Action");
  const executionRequestHash = hash({
    actionId,
    expectedCandidateVersionId: input.expectedCandidateVersionId,
    contentHash: hash(input.content),
    sourceSpanIds: [...new Set(input.sourceSpanIds || [])].sort(),
    changedFields: [...new Set(input.changedFields || [])].sort(),
    changeReason: input.changeReason
  });
  let version = null;
  let created = false;
  let noProgress = false;
  await withTransaction(async (client) => {
    const replay = await client.query("SELECT * FROM agent_candidate_action_events WHERE idempotency_key = $1", [input.idempotencyKey]);
    if (replay.rowCount) {
      const event = mapEvent(replay.rows[0]);
      if (event.actionId !== actionId || event.result?.executionRequestHash !== executionRequestHash) throw new Error("Candidate Action execution idempotency conflict");
      const versionId = event.result?.candidateVersionId;
      if (versionId) {
        const versionResult = await client.query("SELECT * FROM agent_candidate_versions WHERE id = $1", [versionId]);
        version = versionResult.rowCount ? {
          id: versionResult.rows[0].id,
          candidateVersionId: versionResult.rows[0].id,
          candidateId: versionResult.rows[0].candidate_id,
          version: Number(versionResult.rows[0].version),
          contentHash: versionResult.rows[0].content_hash,
          changedFields: versionResult.rows[0].changed_fields
        } : null;
      }
      noProgress = event.eventType === "no-progress";
      return;
    }
    const action = await getActionWithClient(client, actionId, true);
    if (action.route !== "revise" || action.status !== "queued") throw new Error("Candidate Action is not a queued revision");
    if (action.candidateVersionId !== input.expectedCandidateVersionId) throw new Error("Candidate Action revision targets a stale Candidate Version");
    const candidate = await client.query("SELECT candidate.*, run.status AS run_status FROM agent_candidate_records candidate JOIN agent_runs run ON run.id = candidate.run_id WHERE candidate.id = $1 AND candidate.run_id = $2 AND candidate.project_id = $3", [action.candidateId, action.runId, action.projectId]);
    const current = await client.query("SELECT * FROM agent_candidate_versions WHERE candidate_id = $1 ORDER BY version DESC LIMIT 1 FOR UPDATE", [action.candidateId]);
    const findingClosed = await client.query("SELECT 1 FROM agent_candidate_events WHERE finding_id = $1 AND event_type = 'finding-closed' LIMIT 1", [action.findingId]);
    if (!candidate.rowCount || ["completed", "failed", "cancelled", "unsafe-invalid"].includes(candidate.rows[0].run_status) || !current.rowCount || current.rows[0].id !== action.candidateVersionId || findingClosed.rowCount) throw new Error("Candidate Action current Version or Finding binding is invalid");
    const forbidden = input.changedFields.filter((field) => !action.allowedFields.includes(field));
    if (forbidden.length) {
      const error = new Error("Candidate Action revision changes a forbidden field");
      error.code = "CANDIDATE_REVISION_FIELD_FORBIDDEN";
      error.details = { forbidden, allowedFields: action.allowedFields };
      throw error;
    }
    const nextContentHash = hash(input.content);
    if (!input.changedFields.length || nextContentHash === current.rows[0].content_hash) {
      const result = { executionRequestHash, reasonCode: "CANDIDATE_NO_PROGRESS", currentContentHash: current.rows[0].content_hash, nextContentHash, changedFields: input.changedFields };
      await client.query(
        `INSERT INTO agent_candidate_action_events (
          id, action_id, candidate_id, candidate_version_id, finding_id,
          event_type, from_status, to_status, result, result_hash, reason,
          actor_type, researcher_confirmed, idempotency_key
        ) VALUES ($1, $2, $3, $4, $5, 'no-progress', 'queued', 'blocked',
          $6::jsonb, $7, $8, 'harness', TRUE, $9)`,
        [makeId("CAAE"), action.id, action.candidateId, action.candidateVersionId,
          action.findingId, JSON.stringify(result), hash(result), input.changeReason,
          input.idempotencyKey]
      );
      noProgress = true;
      created = true;
      return;
    }
    const started = { expectedCandidateVersionId: action.candidateVersionId, changedFields: input.changedFields };
    await client.query(
      `INSERT INTO agent_candidate_action_events (
        id, action_id, candidate_id, candidate_version_id, finding_id,
        event_type, from_status, to_status, result, result_hash, reason,
        actor_type, researcher_confirmed, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, 'started', 'queued', 'running',
        $6::jsonb, $7, $8, 'researcher', TRUE, $9)`,
      [makeId("CAAE"), action.id, action.candidateId, action.candidateVersionId,
        action.findingId, JSON.stringify(started), hash(started), input.changeReason,
        `${input.idempotencyKey}:started`]
    );
    const revised = await createAgentCandidateRevisionWithClient(client, {
      candidateId: action.candidateId,
      stepId: current.rows[0].step_id,
      content: input.content,
      sourceSpanIds: input.sourceSpanIds,
      changedFields: input.changedFields,
      allowedFields: action.allowedFields,
      verifierFindingIds: [action.findingId],
      revisionType: "minor-fix",
      changeReason: input.changeReason,
      createdByAgentId: "researcher-guided-reviser-v1",
      idempotencyKey: `${input.idempotencyKey}:version`
    });
    version = revised.version;
    const result = { executionRequestHash, candidateVersionId: version.id, parentVersionId: action.candidateVersionId, contentHash: version.contentHash, changedFields: version.changedFields, verifierFindingIds: [action.findingId] };
    await client.query(
      `INSERT INTO agent_candidate_action_events (
        id, action_id, candidate_id, candidate_version_id, finding_id,
        event_type, from_status, to_status, result, result_hash, reason,
        actor_type, researcher_confirmed, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, 'completed', 'running', 'completed',
        $6::jsonb, $7, $8, 'harness', TRUE, $9)`,
      [makeId("CAAE"), action.id, action.candidateId, action.candidateVersionId,
        action.findingId, JSON.stringify(result), hash(result), input.changeReason,
        input.idempotencyKey]
    );
    created = revised.created;
  });
  const action = await getCandidateAction(actionId);
  return { action, candidate: await getAgentCandidate(action.candidateId), version, noProgress, created };
}
