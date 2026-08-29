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

function mapRetrievalReturn(row) {
  if (!row) return null;
  return {
    id: row.id,
    sequence: Number(row.sequence),
    actionId: row.action_id,
    candidateId: row.candidate_id,
    candidateVersionId: row.candidate_version_id,
    findingId: row.finding_id,
    runId: row.run_id,
    stepId: row.step_id,
    artifactId: row.artifact_id,
    approvalId: row.approval_id,
    contextManifestId: row.context_manifest_id,
    verificationReportId: row.verification_report_id,
    toolInvocationIds: row.tool_invocation_ids,
    sourceSpanIds: row.source_span_ids,
    queryHash: row.query_hash,
    modelAssisted: row.model_assisted,
    returnVersion: row.return_version,
    status: row.status,
    returnHash: row.return_hash,
    reason: row.reason,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

function mapAction(row, events = [], retrievalReturn = null) {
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
    retrievalReturn,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

async function getActionWithClient(client, actionId, lock = false) {
  const action = await client.query(`SELECT * FROM agent_candidate_actions WHERE id = $1${lock ? " FOR UPDATE" : ""}`, [actionId]);
  if (!action.rowCount) throw new Error("Candidate Action not found");
  const events = await client.query("SELECT * FROM agent_candidate_action_events WHERE action_id = $1 ORDER BY sequence", [actionId]);
  const retrievalReturn = await client.query("SELECT * FROM agent_candidate_retrieval_returns WHERE action_id = $1", [actionId]);
  return mapAction(action.rows[0], events.rows.map(mapEvent), retrievalReturn.rowCount ? mapRetrievalReturn(retrievalReturn.rows[0]) : null);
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

export async function startCandidateRetrievalActionRecord(actionId, input) {
  if (input.researcherConfirmed !== true) throw new Error("Researcher confirmation is required to execute a Candidate retrieval Action");
  let created = false;
  await withTransaction(async (client) => {
    const replay = await client.query("SELECT * FROM agent_candidate_action_events WHERE idempotency_key = $1", [`${input.idempotencyKey}:started`]);
    if (replay.rowCount) {
      if (replay.rows[0].action_id !== actionId || replay.rows[0].result?.executionRequestHash !== input.executionRequestHash) throw new Error("Candidate retrieval Action idempotency conflict");
      return;
    }
    const action = await getActionWithClient(client, actionId, true);
    if (action.route !== "retrieve" || action.status !== "waiting-for-adapter") throw new Error("Candidate Action is not waiting for the Retrieval Adapter");
    if (action.candidateVersionId !== input.expectedCandidateVersionId) throw new Error("Candidate retrieval Action targets a stale Candidate Version");
    const binding = await client.query(
      `SELECT run.status AS run_status, run.state_version, run.verified_state,
        version.id AS current_version_id
       FROM agent_candidate_records candidate
       JOIN agent_runs run ON run.id = candidate.run_id
       JOIN LATERAL (
         SELECT id FROM agent_candidate_versions WHERE candidate_id = candidate.id
         ORDER BY version DESC LIMIT 1
       ) version ON TRUE
       WHERE candidate.id = $1 AND candidate.run_id = $2 AND candidate.project_id = $3`,
      [action.candidateId, action.runId, action.projectId]
    );
    const findingClosed = await client.query("SELECT 1 FROM agent_candidate_events WHERE finding_id = $1 AND event_type = 'finding-closed' LIMIT 1", [action.findingId]);
    if (!binding.rowCount || binding.rows[0].run_status !== "planned" || Number(binding.rows[0].state_version) !== Number(input.expectedRunStateVersion) || binding.rows[0].verified_state?.planApproved !== true || binding.rows[0].current_version_id !== action.candidateVersionId || findingClosed.rowCount) throw new Error("Candidate retrieval Action Run, Version or Finding binding is invalid");
    const result = { executionRequestHash: input.executionRequestHash, queryHash: input.queryHash, expectedRunStateVersion: Number(input.expectedRunStateVersion), candidateVersionId: action.candidateVersionId, findingId: action.findingId };
    await client.query(
      `INSERT INTO agent_candidate_action_events (
        id, action_id, candidate_id, candidate_version_id, finding_id,
        event_type, from_status, to_status, result, result_hash, reason,
        actor_type, researcher_confirmed, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, 'started', 'waiting-for-adapter', 'running',
        $6::jsonb, $7, $8, 'researcher', TRUE, $9)`,
      [makeId("CAAE"), action.id, action.candidateId, action.candidateVersionId,
        action.findingId, JSON.stringify(result), hash(result), input.reason,
        `${input.idempotencyKey}:started`]
    );
    created = true;
  });
  return { action: await getCandidateAction(actionId), created };
}

export async function completeCandidateRetrievalActionRecord(actionId, input) {
  if (input.researcherConfirmed !== true) throw new Error("Researcher confirmation is required for a Candidate retrieval Return");
  const returnDescriptor = {
    returnVersion: "candidate-retrieval-return-v1",
    actionId,
    executionRequestHash: input.executionRequestHash,
    stepId: input.stepId,
    artifactId: input.artifactId,
    approvalId: input.approvalId,
    contextManifestId: input.contextManifestId,
    verificationReportId: input.verificationReportId,
    toolInvocationIds: [...new Set(input.toolInvocationIds || [])].sort(),
    sourceSpanIds: [...new Set(input.sourceSpanIds || [])].sort(),
    queryHash: input.queryHash,
    modelAssisted: input.modelAssisted === true,
    requiresCandidateRegeneration: true,
    requiresFreshVerification: true
  };
  const returnHash = hash(returnDescriptor);
  let returnId;
  let created = false;
  await withTransaction(async (client) => {
    const existing = await client.query("SELECT * FROM agent_candidate_retrieval_returns WHERE idempotency_key = $1 OR action_id = $2 ORDER BY sequence LIMIT 1", [input.idempotencyKey, actionId]);
    if (existing.rowCount) {
      if (existing.rows[0].return_hash !== returnHash || existing.rows[0].action_id !== actionId) throw new Error("Candidate retrieval Return idempotency conflict");
      returnId = existing.rows[0].id;
      return;
    }
    const action = await getActionWithClient(client, actionId, true);
    if (action.route !== "retrieve" || action.status !== "running") throw new Error("Candidate retrieval Action is not running");
    const binding = await client.query(
      `SELECT run.status AS run_status, version.id AS current_version_id,
        step.run_id AS step_run_id, artifact.run_id AS artifact_run_id,
        artifact.step_id AS artifact_step_id, approval.run_id AS approval_run_id,
        approval.artifact_id AS approval_artifact_id,
        manifest.run_id AS manifest_run_id, manifest.step_id AS manifest_step_id,
        report.run_id AS report_run_id, report.step_id AS report_step_id,
        report.artifact_id AS report_artifact_id, artifact_version.content
       FROM agent_candidate_records candidate
       JOIN agent_runs run ON run.id = candidate.run_id
       JOIN LATERAL (
         SELECT id FROM agent_candidate_versions WHERE candidate_id = candidate.id
         ORDER BY version DESC LIMIT 1
       ) version ON TRUE
       JOIN agent_steps step ON step.id = $4
       JOIN agent_artifacts artifact ON artifact.id = $5
       JOIN agent_artifact_versions artifact_version ON artifact_version.artifact_id = artifact.id AND artifact_version.version = artifact.current_version
       JOIN agent_approval_requests approval ON approval.id = $6
       JOIN agent_context_manifests manifest ON manifest.id = $7
       JOIN agent_verification_reports report ON report.id = $8
       WHERE candidate.id = $1 AND candidate.run_id = $2 AND candidate.project_id = $3`,
      [action.candidateId, action.runId, action.projectId, input.stepId,
        input.artifactId, input.approvalId, input.contextManifestId,
        input.verificationReportId]
    );
    if (!binding.rowCount || binding.rows[0].run_status !== "waiting-for-researcher" || binding.rows[0].current_version_id !== action.candidateVersionId || binding.rows[0].step_run_id !== action.runId || binding.rows[0].artifact_run_id !== action.runId || binding.rows[0].artifact_step_id !== input.stepId || binding.rows[0].approval_run_id !== action.runId || binding.rows[0].approval_artifact_id !== input.artifactId || binding.rows[0].manifest_run_id !== action.runId || binding.rows[0].manifest_step_id !== input.stepId || binding.rows[0].report_run_id !== action.runId || binding.rows[0].report_step_id !== input.stepId || binding.rows[0].report_artifact_id !== input.artifactId) throw new Error("Candidate retrieval Return lineage is invalid");
    const invocations = returnDescriptor.toolInvocationIds.length
      ? await client.query("SELECT id FROM agent_tool_invocations WHERE id = ANY($1::text[]) AND run_id = $2 AND step_id = $3", [returnDescriptor.toolInvocationIds, action.runId, input.stepId])
      : { rowCount: 0 };
    if (Number(invocations.rowCount) !== returnDescriptor.toolInvocationIds.length) throw new Error("Candidate retrieval Return Tool lineage is invalid");
    const artifactSourceSpanIds = new Set((binding.rows[0].content?.sourceSpans || []).map((span) => `${span.documentId}:p${span.pageNumber}`));
    if (returnDescriptor.sourceSpanIds.some((sourceSpanId) => !artifactSourceSpanIds.has(sourceSpanId))) throw new Error("Candidate retrieval Return Source Span lineage is invalid");
    returnId = makeId("CARR");
    await client.query(
      `INSERT INTO agent_candidate_retrieval_returns (
        id, action_id, candidate_id, candidate_version_id, finding_id, run_id,
        step_id, artifact_id, approval_id, context_manifest_id,
        verification_report_id, tool_invocation_ids, source_span_ids,
        query_hash, model_assisted, return_version, status, return_hash,
        reason, researcher_confirmed, created_by, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
        $12::jsonb, $13::jsonb, $14, $15, 'candidate-retrieval-return-v1',
        'draft-awaiting-review', $16, $17, TRUE, 'retrieval-worker', $18)`,
      [returnId, action.id, action.candidateId, action.candidateVersionId,
        action.findingId, action.runId, input.stepId, input.artifactId,
        input.approvalId, input.contextManifestId, input.verificationReportId,
        JSON.stringify(returnDescriptor.toolInvocationIds), JSON.stringify(returnDescriptor.sourceSpanIds),
        input.queryHash, input.modelAssisted === true, returnHash,
        input.reason, input.idempotencyKey]
    );
    const result = { retrievalReturnId: returnId, returnHash, ...returnDescriptor };
    await client.query(
      `INSERT INTO agent_candidate_action_events (
        id, action_id, candidate_id, candidate_version_id, finding_id,
        event_type, from_status, to_status, result, result_hash, reason,
        actor_type, researcher_confirmed, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, 'awaiting-researcher', 'running',
        'awaiting-researcher', $6::jsonb, $7, $8, 'retrieval-worker', TRUE, $9)`,
      [makeId("CAAE"), action.id, action.candidateId, action.candidateVersionId,
        action.findingId, JSON.stringify(result), hash(result), input.reason,
        `${input.idempotencyKey}:event`]
    );
    created = true;
  });
  const action = await getCandidateAction(actionId);
  return { action, retrievalReturn: action.retrievalReturn, created };
}

export async function failCandidateRetrievalActionRecord(actionId, input) {
  await withTransaction(async (client) => {
    const existing = await client.query("SELECT id FROM agent_candidate_action_events WHERE idempotency_key = $1", [input.idempotencyKey]);
    if (existing.rowCount) return;
    const action = await getActionWithClient(client, actionId, true);
    if (action.status !== "running") return;
    const result = { executionRequestHash: input.executionRequestHash, errorCode: input.errorCode || "CANDIDATE_RETRIEVAL_FAILED", errorHash: input.errorHash };
    await client.query(
      `INSERT INTO agent_candidate_action_events (
        id, action_id, candidate_id, candidate_version_id, finding_id,
        event_type, from_status, to_status, result, result_hash, reason,
        actor_type, researcher_confirmed, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, 'failed', 'running', 'failed',
        $6::jsonb, $7, $8, 'harness', FALSE, $9)`,
      [makeId("CAAE"), action.id, action.candidateId, action.candidateVersionId,
        action.findingId, JSON.stringify(result), hash(result), input.reason,
        input.idempotencyKey]
    );
  });
  return { action: await getCandidateAction(actionId) };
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
