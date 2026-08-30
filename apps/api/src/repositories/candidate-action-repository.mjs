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
const REPLAN_GENERATION_ALLOWED_FIELDS = Object.freeze({
  "task-plan": ["stages", "dependencies", "stopConditions"],
  "evidence-draft": ["title", "summary", "limitations", "sourceCitations"],
  "structured-extraction": ["components", "conditions", "unknowns", "sourceCitations", "citationReports", "extractionVersions", "sourceCandidateContentUsed"],
  "hypothesis-draft": ["draftVersion", "runId", "title", "statement", "status", "confidence", "evidenceDraftArtifactId", "evidenceLinks", "opposingEvidenceLinks", "sourceSpanIds", "variables", "limitations", "formalRecordWritten", "assertionStatus", "causalStatus", "falsifiers", "sourceCitations", "sourceCandidateContentUsed"],
  "experiment-proposal": ["proposalVersion", "runId", "hypothesisArtifactId", "hypothesisStatement", "objective", "experiment", "rationale", "sourceSpanIds", "safetyBoundaries", "stopConditions", "executionAuthority", "status", "formalRecordWritten", "proposalHash", "researcherDesignConfirmed", "sourceCandidateContentUsed"],
  "result-analysis": ["analysisVersion", "runId", "proposalCandidateId", "proposalHash", "experimentResultId", "observedOutcome", "observedValue", "expectedValue", "tolerance", "deviation", "classification", "hypothesisImpact", "nextAction", "sourceRecordIds", "limitations", "status", "formalRecordWritten", "analysisHash", "authoritativeInputBinding", "sourceCandidateContentUsed"]
});
const REGENERATION_ALLOWED_FIELDS = Object.freeze({
  finding: ["summary", "claims", "unknowns"],
  "evidence-draft": ["title", "summary", "limitations", "sourceCitations"],
  "structured-extraction": ["components", "conditions", "unknowns", "sourceCitations", "citationReports", "extractionVersions", "sourceCandidateContentUsed"],
  "hypothesis-draft": ["draftVersion", "runId", "title", "statement", "status", "confidence", "evidenceDraftArtifactId", "evidenceLinks", "opposingEvidenceLinks", "sourceSpanIds", "variables", "limitations", "formalRecordWritten", "assertionStatus", "causalStatus", "falsifiers", "sourceCitations", "sourceCandidateContentUsed", "additionalEvidenceLinks", "retrievalSupport"],
  "experiment-proposal": ["proposalVersion", "runId", "hypothesisArtifactId", "hypothesisStatement", "objective", "experiment", "rationale", "sourceSpanIds", "safetyBoundaries", "stopConditions", "executionAuthority", "status", "formalRecordWritten", "proposalHash", "researcherDesignConfirmed", "sourceCandidateContentUsed", "retrievalSupport"],
  "result-analysis": ["analysisVersion", "runId", "proposalCandidateId", "proposalHash", "experimentResultId", "observedOutcome", "observedValue", "expectedValue", "tolerance", "deviation", "classification", "hypothesisImpact", "nextAction", "sourceRecordIds", "limitations", "status", "formalRecordWritten", "analysisHash", "authoritativeInputBinding", "sourceCandidateContentUsed", "additionalSourceSpanIds", "retrievalSupport"]
});

async function assertGeneratorRoutingWithClient(client, { decisionId, actionId, profileHash, generatorVersion, verifierVersion }) {
  const result = await client.query(
    `SELECT decision.status, decision.action_id, decision.selected_profile_hash,
      decision.fallback_allowed, profile.generator_version, profile.verifier_version,
      profile.status AS profile_status, profile.trust_level, profile.evaluation_status
     FROM agent_candidate_generator_routing_decisions decision
     JOIN agent_candidate_generator_profiles profile
       ON profile.profile_id = decision.selected_profile_id
      AND profile.version = decision.selected_profile_version
     WHERE decision.id = $1`,
    [decisionId]
  );
  const row = result.rows[0];
  if (!row || row.status !== "selected" || row.action_id !== actionId || row.selected_profile_hash !== profileHash || row.fallback_allowed !== false || row.generator_version !== generatorVersion || row.verifier_version !== verifierVersion || row.profile_status !== "active" || row.trust_level !== "evaluated" || row.evaluation_status !== "passed") throw new Error("Candidate Generator routing decision is invalid");
}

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

function mapRegenerationReturn(row) {
  if (!row) return null;
  return {
    id: row.id,
    sequence: Number(row.sequence),
    actionId: row.action_id,
    retrievalReturnId: row.retrieval_return_id,
    candidateId: row.candidate_id,
    parentCandidateVersionId: row.parent_candidate_version_id,
    candidateVersionId: row.candidate_version_id,
    originalFindingId: row.original_finding_id,
    verificationFindingId: row.verification_finding_id,
    verificationActionId: row.verification_action_id,
    runId: row.run_id,
    artifactType: row.artifact_type,
    generatorVersion: row.generator_version,
    generationHash: row.generation_hash,
    verifierVersion: row.verifier_version,
    verificationHash: row.verification_hash,
    generatorRoutingDecisionId: row.generator_routing_decision_id,
    changedFields: row.changed_fields,
    sourceSpanIds: row.source_span_ids,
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

function mapReplanDecision(row) {
  if (!row) return null;
  return {
    id: row.id,
    sequence: Number(row.sequence),
    replanReturnId: row.replan_return_id,
    actionId: row.action_id,
    decision: row.decision,
    expectedPlanHash: row.expected_plan_hash,
    expectedVerificationHash: row.expected_verification_hash,
    reason: row.reason,
    decisionHash: row.decision_hash,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

function mapReplanReturn(row, decision = null) {
  if (!row) return null;
  return {
    id: row.id,
    sequence: Number(row.sequence),
    actionId: row.action_id,
    candidateId: row.candidate_id,
    candidateVersionId: row.candidate_version_id,
    findingId: row.finding_id,
    runId: row.run_id,
    projectId: row.project_id,
    researchBriefId: row.research_brief_id,
    researchBriefVersion: Number(row.research_brief_version),
    workflowProtocolId: row.workflow_protocol_id,
    workflowProtocolVersion: Number(row.workflow_protocol_version),
    runStateVersion: Number(row.run_state_version),
    plannerVersion: row.planner_version,
    plan: row.plan,
    planHash: row.plan_hash,
    verifierVersion: row.verifier_version,
    verificationHash: row.verification_hash,
    returnVersion: row.return_version,
    status: row.status,
    returnHash: row.return_hash,
    reason: row.reason,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at),
    decision
  };
}

function mapReplanGenerationReturn(row) {
  if (!row) return null;
  return {
    id: row.id,
    sequence: Number(row.sequence),
    actionId: row.action_id,
    replanReturnId: row.replan_return_id,
    replanDecisionId: row.replan_decision_id,
    candidateId: row.candidate_id,
    parentCandidateVersionId: row.parent_candidate_version_id,
    candidateVersionId: row.candidate_version_id,
    originalFindingId: row.original_finding_id,
    verificationFindingId: row.verification_finding_id,
    verificationActionId: row.verification_action_id,
    runId: row.run_id,
    artifactType: row.artifact_type,
    sourceSpanIds: row.source_span_ids,
    generatorVersion: row.generator_version,
    generationHash: row.generation_hash,
    verifierVersion: row.verifier_version,
    verificationHash: row.verification_hash,
    generatorRoutingDecisionId: row.generator_routing_decision_id,
    changedFields: row.changed_fields,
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

function mapCriticalGenerationReturn(row) {
  if (!row) return null;
  return {
    id: row.id,
    sequence: Number(row.sequence),
    actionId: row.action_id,
    candidateId: row.candidate_id,
    discardedCandidateVersionId: row.discarded_candidate_version_id,
    candidateVersionId: row.candidate_version_id,
    originalFindingId: row.original_finding_id,
    verificationFindingId: row.verification_finding_id,
    verificationActionId: row.verification_action_id,
    runId: row.run_id,
    artifactType: row.artifact_type,
    sourceSpanIds: row.source_span_ids,
    researchBriefId: row.research_brief_id,
    researchBriefVersion: Number(row.research_brief_version),
    workflowProtocolId: row.workflow_protocol_id,
    workflowProtocolVersion: Number(row.workflow_protocol_version),
    generatorVersion: row.generator_version,
    generationHash: row.generation_hash,
    verifierVersion: row.verifier_version,
    verificationHash: row.verification_hash,
    generatorRoutingDecisionId: row.generator_routing_decision_id,
    changedFields: row.changed_fields,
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

function mapAction(row, events = [], retrievalReturn = null, regenerationReturn = null, replanReturn = null, replanGenerationReturn = null, criticalGenerationReturn = null) {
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
    regenerationReturn,
    replanReturn,
    replanGenerationReturn,
    criticalGenerationReturn,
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
  const regenerationReturn = await client.query("SELECT * FROM agent_candidate_regeneration_returns WHERE action_id = $1", [actionId]);
  const replanReturn = await client.query("SELECT * FROM agent_candidate_replan_returns WHERE action_id = $1", [actionId]);
  const replanDecision = replanReturn.rowCount ? await client.query("SELECT * FROM agent_candidate_replan_decisions WHERE replan_return_id = $1", [replanReturn.rows[0].id]) : { rowCount: 0 };
  const replanGenerationReturn = await client.query("SELECT * FROM agent_candidate_replan_generation_returns WHERE action_id = $1", [actionId]);
  const criticalGenerationReturn = await client.query("SELECT * FROM agent_candidate_critical_generation_returns WHERE action_id = $1", [actionId]);
  return mapAction(action.rows[0], events.rows.map(mapEvent), retrievalReturn.rowCount ? mapRetrievalReturn(retrievalReturn.rows[0]) : null, regenerationReturn.rowCount ? mapRegenerationReturn(regenerationReturn.rows[0]) : null, replanReturn.rowCount ? mapReplanReturn(replanReturn.rows[0], replanDecision.rowCount ? mapReplanDecision(replanDecision.rows[0]) : null) : null, replanGenerationReturn.rowCount ? mapReplanGenerationReturn(replanGenerationReturn.rows[0]) : null, criticalGenerationReturn.rowCount ? mapCriticalGenerationReturn(criticalGenerationReturn.rows[0]) : null);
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
        version.id AS current_version_id,
        (SELECT COUNT(*) FROM agent_approval_requests approval
         WHERE approval.run_id = run.id AND approval.status = 'pending') AS pending_approval_count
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
    const row = binding.rows[0];
    const runReady = row?.run_status === "planned" || (row?.run_status === "waiting-for-researcher" && Number(row?.pending_approval_count) === 0);
    if (!row || !runReady || Number(row.state_version) !== Number(input.expectedRunStateVersion) || row.verified_state?.planApproved !== true || row.current_version_id !== action.candidateVersionId || findingClosed.rowCount) throw new Error("Candidate retrieval Action Run, Version or Finding binding is invalid");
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
      `SELECT run.status AS run_status, run.state_version, version.id AS current_version_id,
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

export async function createCandidateRegenerationVersionRecord(actionId, input) {
  if (input.researcherConfirmed !== true) throw new Error("Researcher confirmation is required for Candidate regeneration");
  const allowedFields = REGENERATION_ALLOWED_FIELDS[input.expectedArtifactType];
  if (!allowedFields) throw new Error("Candidate regeneration artifact type is unsupported");
  let version;
  let created = false;
  await withTransaction(async (client) => {
    const action = await getActionWithClient(client, actionId, true);
    if (action.route !== "retrieve" || action.status !== "awaiting-researcher" || !action.retrievalReturn || action.retrievalReturn.returnHash !== input.expectedRetrievalReturnHash || action.candidateVersionId !== input.expectedCandidateVersionId) throw new Error("Candidate regeneration Action or Retrieval Return binding is invalid");
    const binding = await client.query(
      `SELECT run.status AS run_status, run.state_version, candidate.artifact_type,
        version.id AS current_version_id,
        version.parent_version_id AS current_parent_version_id,
        version.idempotency_key AS current_version_idempotency_key,
        artifact.status AS artifact_status, approval.status AS approval_status
       FROM agent_candidate_records candidate
       JOIN agent_runs run ON run.id = candidate.run_id
       JOIN LATERAL (
         SELECT id, parent_version_id, idempotency_key FROM agent_candidate_versions WHERE candidate_id = candidate.id
         ORDER BY version DESC LIMIT 1
       ) version ON TRUE
       JOIN agent_artifacts artifact ON artifact.id = $4
       JOIN agent_approval_requests approval ON approval.id = $5
       WHERE candidate.id = $1 AND candidate.run_id = $2 AND candidate.project_id = $3`,
      [action.candidateId, action.runId, action.projectId, action.retrievalReturn.artifactId, action.retrievalReturn.approvalId]
    );
    const originalClosed = await client.query("SELECT 1 FROM agent_candidate_events WHERE finding_id = $1 AND event_type = 'finding-closed' LIMIT 1", [action.findingId]);
    const currentIsParent = binding.rows[0]?.current_version_id === action.candidateVersionId;
    const currentIsIdempotentRegeneration = binding.rows[0]?.current_parent_version_id === action.candidateVersionId && binding.rows[0]?.current_version_idempotency_key === `${input.idempotencyKey}:version`;
    if (!binding.rowCount || binding.rows[0].run_status !== "waiting-for-researcher" || Number(binding.rows[0].state_version) !== Number(input.expectedRunStateVersion) || binding.rows[0].artifact_type !== input.expectedArtifactType || (!currentIsParent && !currentIsIdempotentRegeneration) || binding.rows[0].artifact_status !== "approved" || binding.rows[0].approval_status !== "approved" || originalClosed.rowCount) throw new Error("Candidate regeneration requires the approved Retrieval Return and open original Finding");
    const regenerated = await createAgentCandidateRevisionWithClient(client, {
      candidateId: action.candidateId,
      stepId: action.retrievalReturn.stepId,
      content: input.content,
      sourceSpanIds: input.sourceSpanIds,
      changedFields: input.changedFields,
      allowedFields,
      verifierFindingIds: [action.findingId],
      revisionType: "regeneration",
      changeReason: input.reason,
      createdByAgentId: input.generatorVersion,
      idempotencyKey: `${input.idempotencyKey}:version`
    });
    version = regenerated.version;
    created = regenerated.created;
  });
  return { candidate: await getAgentCandidate((await getCandidateAction(actionId)).candidateId), version, created };
}

export async function completeCandidateRegenerationActionRecord(actionId, input) {
  if (input.researcherConfirmed !== true) throw new Error("Researcher confirmation is required for a Candidate Regeneration Return");
  const descriptor = {
    returnVersion: "candidate-regeneration-return-v1",
    actionId,
    retrievalReturnId: input.retrievalReturnId,
    parentCandidateVersionId: input.parentCandidateVersionId,
    candidateVersionId: input.candidateVersionId,
    originalFindingId: input.originalFindingId,
    verificationFindingId: input.verificationFindingId,
    verificationActionId: input.verificationActionId,
    artifactType: input.artifactType,
    generatorVersion: input.generatorVersion,
    generationHash: input.generationHash,
    verifierVersion: input.verifierVersion,
    verificationHash: input.verificationHash,
    generatorRoutingDecisionId: input.generatorRoutingDecisionId,
    generatorProfileHash: input.generatorProfileHash,
    changedFields: [...new Set(input.changedFields || [])].sort(),
    sourceSpanIds: [...new Set(input.sourceSpanIds || [])].sort(),
    requiresResearcherReview: true
  };
  const returnHash = hash(descriptor);
  let returnId;
  let created = false;
  await withTransaction(async (client) => {
    const existing = await client.query("SELECT * FROM agent_candidate_regeneration_returns WHERE idempotency_key = $1 OR action_id = $2 ORDER BY sequence LIMIT 1", [input.idempotencyKey, actionId]);
    if (existing.rowCount) {
      if (existing.rows[0].return_hash !== returnHash || existing.rows[0].action_id !== actionId) throw new Error("Candidate Regeneration Return idempotency conflict");
      returnId = existing.rows[0].id;
      return;
    }
    const action = await getActionWithClient(client, actionId, true);
    if (action.route !== "retrieve" || action.status !== "awaiting-researcher" || action.findingId !== input.originalFindingId || action.candidateVersionId !== input.parentCandidateVersionId || action.retrievalReturn?.id !== input.retrievalReturnId) throw new Error("Candidate Regeneration Return Action binding is invalid");
    await assertGeneratorRoutingWithClient(client, { decisionId: input.generatorRoutingDecisionId, actionId, profileHash: input.generatorProfileHash, generatorVersion: input.generatorVersion, verifierVersion: input.verifierVersion });
    const binding = await client.query(
      `SELECT run.status AS run_status, version.id AS current_version_id,
        version.changed_fields AS current_changed_fields,
        version.source_span_ids AS current_source_span_ids,
        version.created_by_agent_id AS current_created_by_agent_id,
        candidate.artifact_type,
        finding.candidate_id AS verification_candidate_id,
        finding.candidate_version_id AS verification_candidate_version_id,
        finding.classification, finding.route AS verification_route,
        finding.findings AS verification_findings,
        verification_action.finding_id AS verification_action_finding_id,
        verification_action.route AS verification_action_route
       FROM agent_candidate_records candidate
       JOIN agent_runs run ON run.id = candidate.run_id
       JOIN LATERAL (
         SELECT id, changed_fields, source_span_ids, created_by_agent_id FROM agent_candidate_versions WHERE candidate_id = candidate.id
         ORDER BY version DESC LIMIT 1
       ) version ON TRUE
       JOIN agent_candidate_findings finding ON finding.id = $4
       JOIN agent_candidate_actions verification_action ON verification_action.id = $5
       WHERE candidate.id = $1 AND candidate.run_id = $2 AND candidate.project_id = $3`,
      [action.candidateId, action.runId, action.projectId, input.verificationFindingId, input.verificationActionId]
    );
    const alreadyClosed = await client.query("SELECT 1 FROM agent_candidate_events WHERE finding_id = $1 AND event_type = 'finding-closed' LIMIT 1", [action.findingId]);
    const verificationEvidence = (binding.rows[0]?.verification_findings || []).find((finding) => finding.code === "SOURCE_GROUNDED_REGENERATION_VERIFIED");
    const versionDiffMatches = hash([...(binding.rows[0]?.current_changed_fields || [])].sort()) === hash(descriptor.changedFields);
    const versionSourcesMatch = hash([...(binding.rows[0]?.current_source_span_ids || [])].sort()) === hash(descriptor.sourceSpanIds);
    if (!binding.rowCount || binding.rows[0].run_status !== "waiting-for-researcher" || binding.rows[0].artifact_type !== input.artifactType || binding.rows[0].current_version_id !== input.candidateVersionId || binding.rows[0].current_created_by_agent_id !== input.generatorVersion || !versionDiffMatches || !versionSourcesMatch || binding.rows[0].verification_candidate_id !== action.candidateId || binding.rows[0].verification_candidate_version_id !== input.candidateVersionId || binding.rows[0].classification !== "correct" || binding.rows[0].verification_route !== "awaiting-researcher" || binding.rows[0].verification_action_finding_id !== input.verificationFindingId || binding.rows[0].verification_action_route !== "awaiting-researcher" || verificationEvidence?.artifactType !== input.artifactType || verificationEvidence?.generatorVersion !== input.generatorVersion || verificationEvidence?.generationHash !== input.generationHash || verificationEvidence?.verifierVersion !== input.verifierVersion || verificationEvidence?.verificationHash !== input.verificationHash || alreadyClosed.rowCount) throw new Error("Candidate fresh Verification or Finding closure binding is invalid");
    const closeEventId = makeId("CANE");
    await client.query(
      `INSERT INTO agent_candidate_events (
        id, candidate_id, candidate_version_id, finding_id, event_type,
        payload, created_by, idempotency_key
      ) VALUES ($1, $2, $3, $4, 'finding-closed', $5::jsonb, $6, $7)`,
      [closeEventId, action.candidateId, action.candidateVersionId, action.findingId,
        JSON.stringify({ reason: "Superseded by source-grounded regeneration and fresh Verification.", regenerationCandidateVersionId: input.candidateVersionId, verificationFindingId: input.verificationFindingId, verificationHash: input.verificationHash }),
        input.verifierVersion,
        `${input.idempotencyKey}:original-finding-closed`]
    );
    returnId = makeId("CAGR");
    await client.query(
      `INSERT INTO agent_candidate_regeneration_returns (
        id, action_id, retrieval_return_id, candidate_id,
        parent_candidate_version_id, candidate_version_id, original_finding_id,
        verification_finding_id, verification_action_id, run_id,
        artifact_type,
        generator_version, generation_hash, verifier_version, verification_hash,
        generator_routing_decision_id, changed_fields, source_span_ids, return_version, status, return_hash,
        reason, researcher_confirmed, created_by, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
        $12, $13, $14, $15, $16, $17::jsonb, $18::jsonb,
        'candidate-regeneration-return-v1', 'awaiting-researcher', $19,
        $20, TRUE, $21, $22)`,
      [returnId, action.id, input.retrievalReturnId, action.candidateId,
        input.parentCandidateVersionId, input.candidateVersionId,
        input.originalFindingId, input.verificationFindingId,
        input.verificationActionId, action.runId, input.artifactType, input.generatorVersion,
        input.generationHash, input.verifierVersion, input.verificationHash,
        input.generatorRoutingDecisionId, JSON.stringify(descriptor.changedFields),
        JSON.stringify(descriptor.sourceSpanIds), returnHash, input.reason,
        input.generatorVersion, input.idempotencyKey]
    );
    const result = { regenerationReturnId: returnId, returnHash, originalFindingClosedEventId: closeEventId, ...descriptor };
    await client.query(
      `INSERT INTO agent_candidate_action_events (
        id, action_id, candidate_id, candidate_version_id, finding_id,
        event_type, from_status, to_status, result, result_hash, reason,
        actor_type, researcher_confirmed, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, 'completed', 'awaiting-researcher',
        'completed', $6::jsonb, $7, $8, 'generator', TRUE, $9)`,
      [makeId("CAAE"), action.id, action.candidateId, action.candidateVersionId,
        action.findingId, JSON.stringify(result), hash(result), input.reason,
        `${input.idempotencyKey}:action-completed`]
    );
    created = true;
  });
  const action = await getCandidateAction(actionId);
  return { action, regenerationReturn: action.regenerationReturn, created };
}

export async function completeCandidateResearcherReviewActionRecord(actionId, input) {
  if (input.researcherConfirmed !== true) throw new Error("Researcher confirmation is required to complete Candidate review");
  await withTransaction(async (client) => {
    const existing = await client.query("SELECT id FROM agent_candidate_action_events WHERE idempotency_key = $1", [input.idempotencyKey]);
    if (existing.rowCount) return;
    const action = await getActionWithClient(client, actionId, true);
    if (action.route !== "awaiting-researcher" || action.status !== "awaiting-researcher" || action.findingId !== input.findingId) throw new Error("Candidate researcher-review Action is not awaiting decision");
    const findingClosed = await client.query("SELECT 1 FROM agent_candidate_events WHERE finding_id = $1 AND event_type = 'finding-closed' LIMIT 1", [input.findingId]);
    if (!findingClosed.rowCount) throw new Error("Candidate Finding must be closed before its review Action completes");
    const result = { findingId: input.findingId, decision: "accepted", reasonHash: hash(input.reason) };
    await client.query(
      `INSERT INTO agent_candidate_action_events (
        id, action_id, candidate_id, candidate_version_id, finding_id,
        event_type, from_status, to_status, result, result_hash, reason,
        actor_type, researcher_confirmed, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, 'completed', 'awaiting-researcher',
        'completed', $6::jsonb, $7, $8, 'researcher', TRUE, $9)`,
      [makeId("CAAE"), action.id, action.candidateId, action.candidateVersionId,
        action.findingId, JSON.stringify(result), hash(result), input.reason,
        input.idempotencyKey]
    );
  });
  return { action: await getCandidateAction(actionId) };
}

export async function createCandidateReplanReturnRecord(actionId, input) {
  if (input.researcherConfirmed !== true) throw new Error("Researcher confirmation is required to create a Candidate Replan Return");
  const { planHash, ...planBody } = input.plan || {};
  const { verificationHash, ...verificationBody } = input.verification || {};
  if (!planHash || hash(planBody) !== planHash || input.verification?.status !== "passed" || input.verification?.classification !== "correct" || hash(verificationBody) !== verificationHash || input.verification?.planHash !== planHash) throw new Error("Candidate Replan or Verifier hash is invalid");
  const descriptor = {
    returnVersion: "candidate-replan-return-v1",
    actionId,
    candidateVersionId: input.plan.candidateVersionId,
    findingId: input.plan.findingId,
    runId: input.plan.runId,
    runStateVersion: Number(input.plan.runStateVersion),
    researchBriefId: input.plan.researchBriefId,
    researchBriefVersion: Number(input.plan.researchBriefVersion),
    workflowProtocolId: input.plan.workflowProtocolId,
    workflowProtocolVersion: Number(input.plan.workflowProtocolVersion),
    plannerVersion: input.plan.planVersion,
    planHash,
    verifierVersion: input.verification.verifierVersion,
    verificationHash,
    generatorRequired: true,
    currentCandidateChanged: false,
    workflowStateChanged: false
  };
  const returnHash = hash(descriptor);
  let returnId;
  let created = false;
  await withTransaction(async (client) => {
    const existing = await client.query("SELECT * FROM agent_candidate_replan_returns WHERE idempotency_key = $1 OR action_id = $2 ORDER BY sequence LIMIT 1", [input.idempotencyKey, actionId]);
    if (existing.rowCount) {
      if (existing.rows[0].return_hash !== returnHash || existing.rows[0].action_id !== actionId) throw new Error("Candidate Replan Return idempotency conflict");
      returnId = existing.rows[0].id;
      return;
    }
    const action = await getActionWithClient(client, actionId, true);
    if (action.route !== "replan" || action.status !== "waiting-for-adapter" || action.candidateVersionId !== input.plan.candidateVersionId || action.findingId !== input.plan.findingId || action.runId !== input.plan.runId) throw new Error("Candidate Replan Action binding is invalid");
    const binding = await client.query(
      `SELECT run.status AS run_status, run.state_version, run.research_brief_id,
        run.research_brief_version, run.workflow_protocol_id,
        run.workflow_protocol_version, version.id AS current_version_id,
        finding.finding_hash, finding.route AS finding_route,
        brief_version.status AS brief_status, brief_version.researcher_confirmed
       FROM agent_candidate_records candidate
       JOIN agent_runs run ON run.id = candidate.run_id
       JOIN LATERAL (
         SELECT id FROM agent_candidate_versions WHERE candidate_id = candidate.id
         ORDER BY version DESC LIMIT 1
       ) version ON TRUE
       JOIN agent_candidate_findings finding ON finding.id = $4
       JOIN research_brief_versions brief_version ON brief_version.brief_id = run.research_brief_id AND brief_version.version = run.research_brief_version
       WHERE candidate.id = $1 AND candidate.run_id = $2 AND candidate.project_id = $3`,
      [action.candidateId, action.runId, action.projectId, action.findingId]
    );
    const findingClosed = await client.query("SELECT 1 FROM agent_candidate_events WHERE finding_id = $1 AND event_type = 'finding-closed' LIMIT 1", [action.findingId]);
    const row = binding.rows[0];
    if (!row || ["completed", "failed", "cancelled", "unsafe-invalid"].includes(row.run_status) || Number(row.state_version) !== Number(input.plan.runStateVersion) || row.current_version_id !== action.candidateVersionId || row.finding_hash !== input.plan.findingHash || row.finding_route !== "replan" || row.research_brief_id !== input.plan.researchBriefId || Number(row.research_brief_version) !== Number(input.plan.researchBriefVersion) || row.workflow_protocol_id !== input.plan.workflowProtocolId || Number(row.workflow_protocol_version) !== Number(input.plan.workflowProtocolVersion) || row.brief_status !== "approved" || row.researcher_confirmed !== true || findingClosed.rowCount) throw new Error("Candidate Replan frozen state binding is invalid");
    const started = { planHash, verificationHash, runStateVersion: Number(input.plan.runStateVersion) };
    await client.query(
      `INSERT INTO agent_candidate_action_events (
        id, action_id, candidate_id, candidate_version_id, finding_id,
        event_type, from_status, to_status, result, result_hash, reason,
        actor_type, researcher_confirmed, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, 'started', 'waiting-for-adapter',
        'running', $6::jsonb, $7, $8, 'researcher', TRUE, $9)`,
      [makeId("CAAE"), action.id, action.candidateId, action.candidateVersionId,
        action.findingId, JSON.stringify(started), hash(started), input.reason,
        `${input.idempotencyKey}:started`]
    );
    returnId = makeId("CARP");
    await client.query(
      `INSERT INTO agent_candidate_replan_returns (
        id, action_id, candidate_id, candidate_version_id, finding_id,
        run_id, project_id, research_brief_id, research_brief_version,
        workflow_protocol_id, workflow_protocol_version, run_state_version,
        planner_version, plan, plan_hash, verifier_version, verification_hash,
        return_version, status, return_hash, reason, researcher_confirmed,
        created_by, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
        $13, $14::jsonb, $15, $16, $17, 'candidate-replan-return-v1',
        'draft-awaiting-review', $18, $19, TRUE, 'candidate-planner-v1', $20)`,
      [returnId, action.id, action.candidateId, action.candidateVersionId,
        action.findingId, action.runId, action.projectId,
        input.plan.researchBriefId, input.plan.researchBriefVersion,
        input.plan.workflowProtocolId, input.plan.workflowProtocolVersion,
        input.plan.runStateVersion, input.plan.planVersion, JSON.stringify(input.plan),
        planHash, input.verification.verifierVersion, verificationHash,
        returnHash, input.reason, input.idempotencyKey]
    );
    const result = { replanReturnId: returnId, returnHash, ...descriptor };
    await client.query(
      `INSERT INTO agent_candidate_action_events (
        id, action_id, candidate_id, candidate_version_id, finding_id,
        event_type, from_status, to_status, result, result_hash, reason,
        actor_type, researcher_confirmed, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, 'awaiting-researcher', 'running',
        'awaiting-researcher', $6::jsonb, $7, $8, 'planner', TRUE, $9)`,
      [makeId("CAAE"), action.id, action.candidateId, action.candidateVersionId,
        action.findingId, JSON.stringify(result), hash(result), input.reason,
        `${input.idempotencyKey}:awaiting-review`]
    );
    created = true;
  });
  const action = await getCandidateAction(actionId);
  return { action, replanReturn: action.replanReturn, created };
}

export async function decideCandidateReplanReturnRecord(actionId, input) {
  if (input.researcherConfirmed !== true) throw new Error("Researcher confirmation is required for Candidate Replan decisions");
  let decisionId;
  let created = false;
  await withTransaction(async (client) => {
    const existing = await client.query("SELECT * FROM agent_candidate_replan_decisions WHERE idempotency_key = $1 OR action_id = $2 ORDER BY sequence LIMIT 1", [input.idempotencyKey, actionId]);
    if (existing.rowCount) {
      if (existing.rows[0].decision !== input.decision || existing.rows[0].expected_plan_hash !== input.expectedPlanHash || existing.rows[0].expected_verification_hash !== input.expectedVerificationHash) throw new Error("Candidate Replan decision idempotency conflict");
      decisionId = existing.rows[0].id;
      return;
    }
    const action = await getActionWithClient(client, actionId, true);
    if (action.route !== "replan" || action.status !== "awaiting-researcher" || !action.replanReturn || action.replanReturn.decision || action.replanReturn.id !== input.replanReturnId || action.replanReturn.planHash !== input.expectedPlanHash || action.replanReturn.verificationHash !== input.expectedVerificationHash) throw new Error("Candidate Replan decision binding is invalid");
    const binding = await client.query(
      `SELECT run.status AS run_status, version.id AS current_version_id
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
    if (!binding.rowCount || ["completed", "failed", "cancelled", "unsafe-invalid"].includes(binding.rows[0].run_status) || binding.rows[0].current_version_id !== action.candidateVersionId || findingClosed.rowCount) throw new Error("Candidate Replan decision current state is invalid");
    const decision = { actionId, replanReturnId: input.replanReturnId, decision: input.decision, expectedPlanHash: input.expectedPlanHash, expectedVerificationHash: input.expectedVerificationHash, reasonHash: hash(input.reason) };
    const decisionHash = hash(decision);
    decisionId = makeId("CARD");
    await client.query(
      `INSERT INTO agent_candidate_replan_decisions (
        id, replan_return_id, action_id, decision, expected_plan_hash,
        expected_verification_hash, reason, decision_hash,
        researcher_confirmed, created_by, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE, 'researcher', $9)`,
      [decisionId, input.replanReturnId, actionId, input.decision,
        input.expectedPlanHash, input.expectedVerificationHash, input.reason,
        decisionHash, input.idempotencyKey]
    );
    const approved = input.decision === "approved";
    const result = { replanDecisionId: decisionId, decisionHash, decision: input.decision, generatorRequired: approved };
    await client.query(
      `INSERT INTO agent_candidate_action_events (
        id, action_id, candidate_id, candidate_version_id, finding_id,
        event_type, from_status, to_status, result, result_hash, reason,
        actor_type, researcher_confirmed, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, 'awaiting-researcher', $7,
        $8::jsonb, $9, $10, 'researcher', TRUE, $11)`,
      [makeId("CAAE"), action.id, action.candidateId, action.candidateVersionId,
        action.findingId, approved ? "waiting-for-adapter" : "blocked",
        approved ? "waiting-for-adapter" : "blocked", JSON.stringify(result),
        hash(result), input.reason, `${input.idempotencyKey}:event`]
    );
    created = true;
  });
  const action = await getCandidateAction(actionId);
  return { action, replanReturn: action.replanReturn, decision: action.replanReturn?.decision, created };
}

export async function createCandidateReplanGenerationVersionRecord(actionId, input) {
  if (input.researcherConfirmed !== true) throw new Error("Researcher confirmation is required for Candidate Replan generation");
  const allowedFields = REPLAN_GENERATION_ALLOWED_FIELDS[input.expectedArtifactType];
  if (!allowedFields) throw new Error("Candidate Replan generation artifact type is unsupported");
  let version;
  let created = false;
  await withTransaction(async (client) => {
    const action = await getActionWithClient(client, actionId, true);
    if (action.route !== "replan" || action.status !== "waiting-for-adapter" || !action.replanReturn?.decision || action.replanReturn.decision.decision !== "approved" || action.replanReturn.id !== input.replanReturnId || action.replanReturn.returnHash !== input.expectedReplanReturnHash || action.replanReturn.decision.id !== input.replanDecisionId || action.replanReturn.decision.decisionHash !== input.expectedReplanDecisionHash || action.candidateVersionId !== input.expectedCandidateVersionId) throw new Error("Candidate Replan generation binding is invalid");
    const binding = await client.query(
      `SELECT run.status AS run_status, run.state_version,
        candidate.artifact_type, version.id AS current_version_id,
        version.parent_version_id AS current_parent_version_id,
        version.idempotency_key AS current_version_idempotency_key
       FROM agent_candidate_records candidate
       JOIN agent_runs run ON run.id = candidate.run_id
       JOIN LATERAL (
         SELECT id, parent_version_id, idempotency_key FROM agent_candidate_versions WHERE candidate_id = candidate.id
         ORDER BY version DESC LIMIT 1
       ) version ON TRUE
       WHERE candidate.id = $1 AND candidate.run_id = $2 AND candidate.project_id = $3`,
      [action.candidateId, action.runId, action.projectId]
    );
    const findingClosed = await client.query("SELECT 1 FROM agent_candidate_events WHERE finding_id = $1 AND event_type = 'finding-closed' LIMIT 1", [action.findingId]);
    const row = binding.rows[0];
    const currentIsParent = row?.current_version_id === action.candidateVersionId;
    const currentIsReplay = row?.current_parent_version_id === action.candidateVersionId && row?.current_version_idempotency_key === `${input.idempotencyKey}:version`;
    if (!row || ["completed", "failed", "cancelled", "unsafe-invalid"].includes(row.run_status) || Number(row.state_version) !== Number(input.expectedRunStateVersion) || row.artifact_type !== input.expectedArtifactType || (!currentIsParent && !currentIsReplay) || findingClosed.rowCount) throw new Error("Candidate Replan generation current state is invalid");
    const parentVersion = await client.query("SELECT step_id FROM agent_candidate_versions WHERE id = $1", [action.candidateVersionId]);
    if (!parentVersion.rowCount) throw new Error("Candidate Replan parent Version is unavailable");
    const generated = await createAgentCandidateRevisionWithClient(client, {
      candidateId: action.candidateId,
      stepId: parentVersion.rows[0].step_id,
      content: input.content,
      sourceSpanIds: input.sourceSpanIds || [],
      changedFields: input.changedFields,
      allowedFields,
      verifierFindingIds: [action.findingId],
      revisionType: "major-revision",
      changeReason: input.reason,
      createdByAgentId: input.generatorVersion,
      idempotencyKey: `${input.idempotencyKey}:version`
    });
    version = generated.version;
    created = generated.created;
  });
  return { candidate: await getAgentCandidate((await getCandidateAction(actionId)).candidateId), version, created };
}

export async function completeCandidateReplanGenerationActionRecord(actionId, input) {
  if (input.researcherConfirmed !== true) throw new Error("Researcher confirmation is required for Candidate Replan Generation Return");
  const descriptor = {
    returnVersion: "candidate-replan-generation-return-v1",
    actionId,
    replanReturnId: input.replanReturnId,
    replanDecisionId: input.replanDecisionId,
    parentCandidateVersionId: input.parentCandidateVersionId,
    candidateVersionId: input.candidateVersionId,
    originalFindingId: input.originalFindingId,
    verificationFindingId: input.verificationFindingId,
    verificationActionId: input.verificationActionId,
    artifactType: input.artifactType,
    sourceSpanIds: [...new Set(input.sourceSpanIds || [])].sort(),
    generatorVersion: input.generatorVersion,
    generationHash: input.generationHash,
    verifierVersion: input.verifierVersion,
    verificationHash: input.verificationHash,
    generatorRoutingDecisionId: input.generatorRoutingDecisionId,
    generatorProfileHash: input.generatorProfileHash,
    changedFields: [...new Set(input.changedFields || [])].sort(),
    requiresResearcherReview: true
  };
  const returnHash = hash(descriptor);
  let returnId;
  let created = false;
  await withTransaction(async (client) => {
    const existing = await client.query("SELECT * FROM agent_candidate_replan_generation_returns WHERE idempotency_key = $1 OR action_id = $2 ORDER BY sequence LIMIT 1", [input.idempotencyKey, actionId]);
    if (existing.rowCount) {
      if (existing.rows[0].return_hash !== returnHash || existing.rows[0].action_id !== actionId) throw new Error("Candidate Replan Generation Return idempotency conflict");
      returnId = existing.rows[0].id;
      return;
    }
    const action = await getActionWithClient(client, actionId, true);
    if (action.route !== "replan" || action.status !== "waiting-for-adapter" || action.findingId !== input.originalFindingId || action.candidateVersionId !== input.parentCandidateVersionId || action.replanReturn?.id !== input.replanReturnId || action.replanReturn?.decision?.id !== input.replanDecisionId || action.replanReturn?.decision?.decision !== "approved") throw new Error("Candidate Replan Generation Return Action binding is invalid");
    await assertGeneratorRoutingWithClient(client, { decisionId: input.generatorRoutingDecisionId, actionId, profileHash: input.generatorProfileHash, generatorVersion: input.generatorVersion, verifierVersion: input.verifierVersion });
    const binding = await client.query(
      `SELECT run.status AS run_status, version.id AS current_version_id,
        version.changed_fields AS current_changed_fields,
        version.source_span_ids AS current_source_span_ids,
        version.created_by_agent_id AS current_created_by_agent_id,
        candidate.artifact_type,
        finding.candidate_id AS verification_candidate_id,
        finding.candidate_version_id AS verification_candidate_version_id,
        finding.classification, finding.route AS verification_route,
        finding.findings AS verification_findings,
        verification_action.finding_id AS verification_action_finding_id,
        verification_action.route AS verification_action_route
       FROM agent_candidate_records candidate
       JOIN agent_runs run ON run.id = candidate.run_id
       JOIN LATERAL (
         SELECT id, changed_fields, source_span_ids, created_by_agent_id FROM agent_candidate_versions WHERE candidate_id = candidate.id
         ORDER BY version DESC LIMIT 1
       ) version ON TRUE
       JOIN agent_candidate_findings finding ON finding.id = $4
       JOIN agent_candidate_actions verification_action ON verification_action.id = $5
       WHERE candidate.id = $1 AND candidate.run_id = $2 AND candidate.project_id = $3`,
      [action.candidateId, action.runId, action.projectId, input.verificationFindingId, input.verificationActionId]
    );
    const alreadyClosed = await client.query("SELECT 1 FROM agent_candidate_events WHERE finding_id = $1 AND event_type = 'finding-closed' LIMIT 1", [action.findingId]);
    const verificationEvidence = (binding.rows[0]?.verification_findings || []).find((finding) => finding.code === "REPLAN_REPLACEMENT_VERIFIED");
    const diffMatches = hash([...(binding.rows[0]?.current_changed_fields || [])].sort()) === hash(descriptor.changedFields);
    const row = binding.rows[0];
    if (!row || ["completed", "failed", "cancelled", "unsafe-invalid"].includes(row.run_status) || row.artifact_type !== input.artifactType || row.current_version_id !== input.candidateVersionId || row.current_created_by_agent_id !== input.generatorVersion || !diffMatches || hash([...(row.current_source_span_ids || [])].sort()) !== hash(descriptor.sourceSpanIds) || row.verification_candidate_id !== action.candidateId || row.verification_candidate_version_id !== input.candidateVersionId || row.classification !== "correct" || row.verification_route !== "awaiting-researcher" || row.verification_action_finding_id !== input.verificationFindingId || row.verification_action_route !== "awaiting-researcher" || verificationEvidence?.artifactType !== input.artifactType || verificationEvidence?.generatorVersion !== input.generatorVersion || verificationEvidence?.generationHash !== input.generationHash || verificationEvidence?.verifierVersion !== input.verifierVersion || verificationEvidence?.verificationHash !== input.verificationHash || alreadyClosed.rowCount) throw new Error("Candidate Replan replacement fresh Verification binding is invalid");
    const closeEventId = makeId("CANE");
    await client.query(
      `INSERT INTO agent_candidate_events (
        id, candidate_id, candidate_version_id, finding_id, event_type,
        payload, created_by, idempotency_key
      ) VALUES ($1, $2, $3, $4, 'finding-closed', $5::jsonb,
        $6, $7)`,
      [closeEventId, action.candidateId, action.candidateVersionId, action.findingId,
        JSON.stringify({ reason: "Superseded by approved Replan replacement and fresh Verification.", replacementCandidateVersionId: input.candidateVersionId, verificationFindingId: input.verificationFindingId, verificationHash: input.verificationHash }),
        input.verifierVersion,
        `${input.idempotencyKey}:original-finding-closed`]
    );
    returnId = makeId("CAGP");
    await client.query(
      `INSERT INTO agent_candidate_replan_generation_returns (
        id, action_id, replan_return_id, replan_decision_id, candidate_id,
        parent_candidate_version_id, candidate_version_id, original_finding_id,
        verification_finding_id, verification_action_id, run_id,
        artifact_type, source_span_ids,
        generator_version, generation_hash, verifier_version, verification_hash,
        generator_routing_decision_id, changed_fields, return_version, status, return_hash, reason,
        researcher_confirmed, created_by, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
        $13::jsonb, $14, $15, $16, $17, $18, $19::jsonb,
        'candidate-replan-generation-return-v1', 'awaiting-researcher', $20,
        $21, TRUE, $22, $23)`,
      [returnId, action.id, input.replanReturnId, input.replanDecisionId,
        action.candidateId, input.parentCandidateVersionId,
        input.candidateVersionId, input.originalFindingId,
        input.verificationFindingId, input.verificationActionId, action.runId,
        input.artifactType, JSON.stringify(descriptor.sourceSpanIds),
        input.generatorVersion, input.generationHash, input.verifierVersion,
        input.verificationHash, input.generatorRoutingDecisionId,
        JSON.stringify(descriptor.changedFields), returnHash, input.reason,
        input.generatorVersion, input.idempotencyKey]
    );
    const result = { replanGenerationReturnId: returnId, returnHash, originalFindingClosedEventId: closeEventId, ...descriptor };
    await client.query(
      `INSERT INTO agent_candidate_action_events (
        id, action_id, candidate_id, candidate_version_id, finding_id,
        event_type, from_status, to_status, result, result_hash, reason,
        actor_type, researcher_confirmed, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, 'completed', 'waiting-for-adapter',
        'completed', $6::jsonb, $7, $8, 'generator', TRUE, $9)`,
      [makeId("CAAE"), action.id, action.candidateId, action.candidateVersionId,
        action.findingId, JSON.stringify(result), hash(result), input.reason,
        `${input.idempotencyKey}:action-completed`]
    );
    created = true;
  });
  const action = await getCandidateAction(actionId);
  return { action, replanGenerationReturn: action.replanGenerationReturn, created };
}

export async function createCandidateCriticalGenerationVersionRecord(actionId, input) {
  if (input.researcherConfirmed !== true) throw new Error("Researcher confirmation is required for critical Candidate replacement");
  let version;
  let created = false;
  await withTransaction(async (client) => {
    const action = await getActionWithClient(client, actionId, true);
    if (action.route !== "regenerate" || action.status !== "waiting-for-adapter" || action.candidateVersionId !== input.expectedCandidateVersionId || action.findingId !== input.findingId) throw new Error("Critical Candidate replacement Action binding is invalid");
    const binding = await client.query(
      `SELECT run.status AS run_status, run.state_version, run.research_brief_id,
        run.research_brief_version, run.workflow_protocol_id,
        run.workflow_protocol_version, candidate.artifact_type,
        version.id AS current_version_id, version.parent_version_id AS current_parent_version_id,
        version.idempotency_key AS current_version_idempotency_key,
        finding.classification
       FROM agent_candidate_records candidate
       JOIN agent_runs run ON run.id = candidate.run_id
       JOIN LATERAL (
         SELECT id, parent_version_id, idempotency_key FROM agent_candidate_versions WHERE candidate_id = candidate.id
         ORDER BY version DESC LIMIT 1
       ) version ON TRUE
       JOIN agent_candidate_findings finding ON finding.id = $4
       WHERE candidate.id = $1 AND candidate.run_id = $2 AND candidate.project_id = $3`,
      [action.candidateId, action.runId, action.projectId, action.findingId]
    );
    const findingClosed = await client.query("SELECT 1 FROM agent_candidate_events WHERE finding_id = $1 AND event_type = 'finding-closed' LIMIT 1", [action.findingId]);
    const row = binding.rows[0];
    const currentIsParent = row?.current_version_id === action.candidateVersionId;
    const currentIsReplay = row?.current_parent_version_id === action.candidateVersionId && row?.current_version_idempotency_key === `${input.idempotencyKey}:version`;
    if (!row || ["completed", "failed", "cancelled", "unsafe-invalid"].includes(row.run_status) || Number(row.state_version) !== Number(input.expectedRunStateVersion) || row.research_brief_id !== input.researchBriefId || Number(row.research_brief_version) !== Number(input.researchBriefVersion) || row.workflow_protocol_id !== input.workflowProtocolId || Number(row.workflow_protocol_version) !== Number(input.workflowProtocolVersion) || row.artifact_type !== input.expectedArtifactType || row.classification !== "critically-flawed" || (!currentIsParent && !currentIsReplay) || findingClosed.rowCount) throw new Error("Critical Candidate replacement frozen state is invalid");
    const parentVersion = await client.query("SELECT step_id FROM agent_candidate_versions WHERE id = $1", [action.candidateVersionId]);
    if (!parentVersion.rowCount) throw new Error("Critical Candidate parent Version is unavailable");
    const generated = await createAgentCandidateRevisionWithClient(client, {
      candidateId: action.candidateId,
      stepId: parentVersion.rows[0].step_id,
      content: input.content,
      sourceSpanIds: input.sourceSpanIds || [],
      changedFields: ["__fullReplacement__"],
      allowedFields: ["__fullReplacement__"],
      verifierFindingIds: [action.findingId],
      revisionType: "regeneration",
      changeReason: input.reason,
      createdByAgentId: input.generatorVersion,
      idempotencyKey: `${input.idempotencyKey}:version`
    });
    version = generated.version;
    created = generated.created;
  });
  return { candidate: await getAgentCandidate((await getCandidateAction(actionId)).candidateId), version, created };
}

export async function completeCandidateCriticalGenerationActionRecord(actionId, input) {
  if (input.researcherConfirmed !== true) throw new Error("Researcher confirmation is required for Critical Generation Return");
  const descriptor = {
    returnVersion: "candidate-critical-generation-return-v1",
    actionId,
    discardedCandidateVersionId: input.discardedCandidateVersionId,
    candidateVersionId: input.candidateVersionId,
    originalFindingId: input.originalFindingId,
    verificationFindingId: input.verificationFindingId,
    verificationActionId: input.verificationActionId,
    researchBriefId: input.researchBriefId,
    researchBriefVersion: input.researchBriefVersion,
    workflowProtocolId: input.workflowProtocolId,
    workflowProtocolVersion: input.workflowProtocolVersion,
    artifactType: input.artifactType,
    sourceSpanIds: [...new Set(input.sourceSpanIds || [])].sort(),
    generatorVersion: input.generatorVersion,
    generationHash: input.generationHash,
    verifierVersion: input.verifierVersion,
    verificationHash: input.verificationHash,
    generatorRoutingDecisionId: input.generatorRoutingDecisionId,
    generatorProfileHash: input.generatorProfileHash,
    changedFields: ["__fullReplacement__"],
    flawedContentReused: false,
    requiresResearcherReview: true
  };
  const returnHash = hash(descriptor);
  let returnId;
  let created = false;
  await withTransaction(async (client) => {
    const existing = await client.query("SELECT * FROM agent_candidate_critical_generation_returns WHERE idempotency_key = $1 OR action_id = $2 ORDER BY sequence LIMIT 1", [input.idempotencyKey, actionId]);
    if (existing.rowCount) {
      if (existing.rows[0].return_hash !== returnHash || existing.rows[0].action_id !== actionId) throw new Error("Critical Generation Return idempotency conflict");
      returnId = existing.rows[0].id;
      return;
    }
    const action = await getActionWithClient(client, actionId, true);
    if (action.route !== "regenerate" || action.status !== "waiting-for-adapter" || action.findingId !== input.originalFindingId || action.candidateVersionId !== input.discardedCandidateVersionId) throw new Error("Critical Generation Return Action binding is invalid");
    await assertGeneratorRoutingWithClient(client, { decisionId: input.generatorRoutingDecisionId, actionId, profileHash: input.generatorProfileHash, generatorVersion: input.generatorVersion, verifierVersion: input.verifierVersion });
    const binding = await client.query(
      `SELECT run.status AS run_status, version.id AS current_version_id,
        version.changed_fields AS current_changed_fields,
        version.source_span_ids AS current_source_span_ids,
        version.created_by_agent_id AS current_created_by_agent_id,
        finding.candidate_id AS verification_candidate_id,
        finding.candidate_version_id AS verification_candidate_version_id,
        finding.classification, finding.route AS verification_route,
        finding.findings AS verification_findings,
        verification_action.finding_id AS verification_action_finding_id,
        verification_action.route AS verification_action_route
       FROM agent_candidate_records candidate
       JOIN agent_runs run ON run.id = candidate.run_id
       JOIN LATERAL (
         SELECT id, changed_fields, source_span_ids, created_by_agent_id FROM agent_candidate_versions WHERE candidate_id = candidate.id
         ORDER BY version DESC LIMIT 1
       ) version ON TRUE
       JOIN agent_candidate_findings finding ON finding.id = $4
       JOIN agent_candidate_actions verification_action ON verification_action.id = $5
       WHERE candidate.id = $1 AND candidate.run_id = $2 AND candidate.project_id = $3`,
      [action.candidateId, action.runId, action.projectId, input.verificationFindingId, input.verificationActionId]
    );
    const alreadyClosed = await client.query("SELECT 1 FROM agent_candidate_events WHERE finding_id = $1 AND event_type = 'finding-closed' LIMIT 1", [action.findingId]);
    const row = binding.rows[0];
    const evidence = (row?.verification_findings || []).find((finding) => finding.code === "CRITICAL_REPLACEMENT_VERIFIED");
    if (!row || ["completed", "failed", "cancelled", "unsafe-invalid"].includes(row.run_status) || row.current_version_id !== input.candidateVersionId || row.current_created_by_agent_id !== input.generatorVersion || hash([...(row.current_changed_fields || [])].sort()) !== hash(["__fullReplacement__"]) || hash([...(row.current_source_span_ids || [])].sort()) !== hash(descriptor.sourceSpanIds) || row.verification_candidate_id !== action.candidateId || row.verification_candidate_version_id !== input.candidateVersionId || row.classification !== "correct" || row.verification_route !== "awaiting-researcher" || row.verification_action_finding_id !== input.verificationFindingId || row.verification_action_route !== "awaiting-researcher" || evidence?.artifactType !== input.artifactType || evidence?.generatorVersion !== input.generatorVersion || evidence?.generationHash !== input.generationHash || evidence?.verifierVersion !== input.verifierVersion || evidence?.verificationHash !== input.verificationHash || alreadyClosed.rowCount) throw new Error("Critical replacement fresh Verification binding is invalid");
    const closeEventId = makeId("CANE");
    await client.query(
      `INSERT INTO agent_candidate_events (
        id, candidate_id, candidate_version_id, finding_id, event_type,
        payload, created_by, idempotency_key
      ) VALUES ($1, $2, $3, $4, 'finding-closed', $5::jsonb,
        $6, $7)`,
      [closeEventId, action.candidateId, action.candidateVersionId, action.findingId,
        JSON.stringify({ reason: "Discarded and replaced after fresh Critical Candidate Verification.", replacementCandidateVersionId: input.candidateVersionId, verificationFindingId: input.verificationFindingId, verificationHash: input.verificationHash }),
        input.verifierVersion,
        `${input.idempotencyKey}:original-finding-closed`]
    );
    returnId = makeId("CAGC");
    await client.query(
      `INSERT INTO agent_candidate_critical_generation_returns (
        id, action_id, candidate_id, discarded_candidate_version_id,
        candidate_version_id, original_finding_id, verification_finding_id,
        verification_action_id, run_id, artifact_type, source_span_ids,
        research_brief_id, research_brief_version, workflow_protocol_id, workflow_protocol_version,
        generator_version, generation_hash, verifier_version, verification_hash,
        generator_routing_decision_id, changed_fields, return_version, status, return_hash, reason,
        researcher_confirmed, created_by, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb,
        $12, $13, $14, $15, $16, $17, $18, $19, $20, $21::jsonb,
        'candidate-critical-generation-return-v1', 'awaiting-researcher', $22,
        $23, TRUE, $24, $25)`,
      [returnId, action.id, action.candidateId, input.discardedCandidateVersionId,
        input.candidateVersionId, input.originalFindingId,
        input.verificationFindingId, input.verificationActionId, action.runId,
        input.artifactType, JSON.stringify(descriptor.sourceSpanIds),
        input.researchBriefId, input.researchBriefVersion,
        input.workflowProtocolId, input.workflowProtocolVersion,
        input.generatorVersion, input.generationHash, input.verifierVersion,
        input.verificationHash, input.generatorRoutingDecisionId,
        JSON.stringify(["__fullReplacement__"]), returnHash, input.reason,
        input.generatorVersion, input.idempotencyKey]
    );
    const result = { criticalGenerationReturnId: returnId, returnHash, originalFindingClosedEventId: closeEventId, ...descriptor };
    await client.query(
      `INSERT INTO agent_candidate_action_events (
        id, action_id, candidate_id, candidate_version_id, finding_id,
        event_type, from_status, to_status, result, result_hash, reason,
        actor_type, researcher_confirmed, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, 'completed', 'waiting-for-adapter',
        'completed', $6::jsonb, $7, $8, 'generator', TRUE, $9)`,
      [makeId("CAAE"), action.id, action.candidateId, action.candidateVersionId,
        action.findingId, JSON.stringify(result), hash(result), input.reason,
        `${input.idempotencyKey}:action-completed`]
    );
    created = true;
  });
  const action = await getCandidateAction(actionId);
  return { action, criticalGenerationReturn: action.criticalGenerationReturn, created };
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
