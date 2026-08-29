import crypto from "node:crypto";
import { query, withTransaction } from "./database.mjs";
import { createAgentCandidateWithClient, getAgentCandidate } from "./agent-candidate-repository.mjs";
import {
  assertRunWorkflowStageStatusWithClient,
  findRunWorkflowStageByCandidateVersionWithClient,
  findRunWorkflowStageByOutputWithClient,
  transitionRunWorkflowStageWithClient
} from "./workflow-stage-repository.mjs";
import { reconcileWorkflowRequirementsWithClient } from "./requirement-review-repository.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value ? new Date(value).toISOString() : null;

function mapApproval(row) {
  return {
    id: row.id,
    runId: row.run_id,
    candidateId: row.candidate_id,
    candidateVersionId: row.candidate_version_id,
    approvalType: row.approval_type,
    requestedAction: row.requested_action,
    rationale: row.rationale,
    riskLevel: row.risk_level,
    requiredReviewer: row.required_reviewer,
    status: row.status,
    decisionReason: row.decision_reason,
    researcherConfirmed: row.researcher_confirmed,
    requestedByRole: row.requested_by_role,
    requestedAt: iso(row.requested_at),
    decidedBy: row.decided_by,
    decidedAt: iso(row.decided_at),
    idempotencyKey: row.idempotency_key
  };
}

function mapEvent(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    approvalId: row.approval_id,
    candidateId: row.candidate_id,
    candidateVersionId: row.candidate_version_id,
    eventType: row.event_type,
    actorType: row.actor_type,
    payload: row.payload,
    createdAt: iso(row.created_at)
  };
}

export async function createVerifiedScientificCandidate({
  runId,
  projectId,
  stepId,
  artifactType,
  content,
  sourceSpanIds,
  createdByAgentId,
  idempotencyKey,
  verification,
  approvalType,
  requestedAction,
  rationale,
  riskLevel
}) {
  let stored;
  await withTransaction(async (client) => {
    const existing = await client.query(
      "SELECT * FROM agent_scientific_candidate_approvals WHERE idempotency_key = $1",
      [`${idempotencyKey}:approval`]
    );
    if (existing.rowCount) {
      stored = { candidateId: existing.rows[0].candidate_id, approval: mapApproval(existing.rows[0]), created: false };
      return;
    }
    if (verification?.status !== "passed" || verification.classification !== "correct") {
      const error = new Error("Scientific Candidate failed independent Verification");
      error.code = "SCIENTIFIC_CANDIDATE_VERIFICATION_FAILED";
      error.details = { findings: verification?.findings || [] };
      throw error;
    }
    const stage = await findRunWorkflowStageByOutputWithClient(client, { runId, outputArtifactType: artifactType });
    if (!stage) throw new Error(`Workflow Stage for ${artifactType} not found`);
    await assertRunWorkflowStageStatusWithClient(client, {
      runId,
      stageIndex: stage.stageIndex,
      allowedStatuses: ["ready", "in-progress"]
    });
    const candidate = await createAgentCandidateWithClient(client, {
      runId,
      projectId,
      artifactType,
      scope: "run",
      stepId,
      content,
      sourceSpanIds,
      createdByAgentId,
      idempotencyKey
    });
    const findingId = makeId("CANF");
    await client.query(
      `INSERT INTO agent_candidate_findings (
        id, candidate_id, candidate_version_id, classification, route, status,
        findings, finding_hash, reason, created_by, idempotency_key
      ) VALUES ($1, $2, $3, 'correct', 'awaiting-researcher', 'closed',
        $4::jsonb, $5, $6, 'verifier-auditor', $7)`,
      [findingId, candidate.candidateId, candidate.candidateVersionId,
        JSON.stringify(verification.findings), verification.verificationHash,
        `${artifactType} passed ${verification.verifierVersion}.`, `${idempotencyKey}:verification`]
    );
    await client.query(
      `INSERT INTO agent_candidate_events (
        id, candidate_id, candidate_version_id, finding_id, event_type,
        payload, created_by, idempotency_key
      ) VALUES ($1, $2, $3, $4, 'verified', $5::jsonb,
        'verifier-auditor', $6)`,
      [makeId("CANE"), candidate.candidateId, candidate.candidateVersionId, findingId,
        JSON.stringify({ classification: "correct", route: "awaiting-researcher", verificationHash: verification.verificationHash }),
        `${idempotencyKey}:verification-event`]
    );
    const approvalId = makeId("SCA");
    const approval = await client.query(
      `INSERT INTO agent_scientific_candidate_approvals (
        id, run_id, candidate_id, candidate_version_id, approval_type,
        requested_action, rationale, risk_level, required_reviewer, status,
        requested_by_role, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8,
        'researcher', 'pending', $9, $10)
      RETURNING *`,
      [approvalId, runId, candidate.candidateId, candidate.candidateVersionId,
        approvalType, requestedAction, rationale, riskLevel, createdByAgentId,
        `${idempotencyKey}:approval`]
    );
    await client.query(
      `INSERT INTO agent_scientific_candidate_approval_events (
        id, run_id, approval_id, candidate_id, candidate_version_id,
        event_type, actor_type, payload
      ) VALUES ($1, $2, $3, $4, $5, 'requested', 'harness', $6::jsonb)`,
      [makeId("SCE"), runId, approvalId, candidate.candidateId, candidate.candidateVersionId,
        JSON.stringify({ approvalType, verificationHash: verification.verificationHash, executionAuthority: content.executionAuthority || null })]
    );
    await transitionRunWorkflowStageWithClient(client, {
      runId,
      stageIndex: stage.stageIndex,
      toStatus: "waiting-approval",
      reason: `${artifactType}-candidate-verified-awaiting-researcher`,
      verificationIds: [findingId],
      approvalIds: [approvalId],
      candidateVersionIds: [candidate.candidateVersionId],
      expectedOutputArtifactType: artifactType
    });
    stored = { candidateId: candidate.candidateId, approval: mapApproval(approval.rows[0]), created: candidate.created };
  });
  return { candidate: await getAgentCandidate(stored.candidateId), approval: stored.approval, created: stored.created };
}

export async function decideScientificCandidateApproval(approvalId, { decision, reason, researcherConfirmed }) {
  let runId;
  await withTransaction(async (client) => {
    const result = await client.query(
      `SELECT approval.*, candidate.artifact_type
       FROM agent_scientific_candidate_approvals approval
       JOIN agent_candidate_records candidate ON candidate.id = approval.candidate_id
       WHERE approval.id = $1 FOR UPDATE OF approval, candidate`,
      [approvalId]
    );
    if (!result.rowCount) throw new Error("Scientific Candidate Approval not found");
    const approval = result.rows[0];
    if (approval.status !== "pending") throw new Error("Scientific Candidate Approval is already decided");
    if (researcherConfirmed !== true) throw new Error("Researcher confirmation is required");
    runId = approval.run_id;
    const stage = await findRunWorkflowStageByCandidateVersionWithClient(client, {
      runId,
      candidateVersionId: approval.candidate_version_id
    });
    if (!stage || stage.outputArtifactType !== approval.artifact_type || stage.status !== "waiting-approval") {
      const error = new Error("Scientific Candidate Approval does not match the current Workflow Stage");
      error.code = "WORKFLOW_STAGE_NOT_READY";
      throw error;
    }
    await client.query(
      `UPDATE agent_scientific_candidate_approvals
       SET status = $2, decision_reason = $3, researcher_confirmed = TRUE,
           decided_by = 'researcher', decided_at = NOW()
       WHERE id = $1`,
      [approvalId, decision, reason]
    );
    await client.query(
      `INSERT INTO agent_scientific_candidate_approval_events (
        id, run_id, approval_id, candidate_id, candidate_version_id,
        event_type, actor_type, payload
      ) VALUES ($1, $2, $3, $4, $5, $6, 'researcher', $7::jsonb)`,
      [makeId("SCE"), runId, approvalId, approval.candidate_id,
        approval.candidate_version_id, decision, JSON.stringify({ reason })]
    );
    const approved = decision === "approved";
    await transitionRunWorkflowStageWithClient(client, {
      runId,
      stageIndex: stage.stageIndex,
      toStatus: approved ? "completed" : "blocked",
      reason: approved ? `researcher-approved-${stage.stageId}` : `researcher-rejected-${stage.stageId}`,
      actorType: "researcher",
      approvalIds: [approvalId],
      candidateVersionIds: [approval.candidate_version_id],
      expectedOutputArtifactType: approval.artifact_type
    });
    if (approved) {
      await transitionRunWorkflowStageWithClient(client, {
        runId,
        stageIndex: stage.stageIndex + 1,
        toStatus: "ready",
        reason: `${stage.stageId}-completed`,
        actorType: "harness",
        allowMissing: true
      });
      if (stage.stageIndex === 5) {
        await reconcileWorkflowRequirementsWithClient(client, runId);
      }
    }
  });
  const [approval, candidate] = await Promise.all([
    query("SELECT * FROM agent_scientific_candidate_approvals WHERE id = $1", [approvalId]),
    query("SELECT candidate_id FROM agent_scientific_candidate_approvals WHERE id = $1", [approvalId])
  ]);
  return { approval: mapApproval(approval.rows[0]), candidate: await getAgentCandidate(candidate.rows[0].candidate_id), runId };
}

export async function getApprovedScientificCandidateApproval(candidateId, approvalType) {
  const result = await query(
    `SELECT * FROM agent_scientific_candidate_approvals
     WHERE candidate_id = $1 AND approval_type = $2 AND status = 'approved'
     ORDER BY decided_at DESC LIMIT 1`,
    [candidateId, approvalType]
  );
  return result.rowCount ? mapApproval(result.rows[0]) : null;
}

export async function listRunScientificCandidateApprovals(runId) {
  const [approvals, events] = await Promise.all([
    query("SELECT * FROM agent_scientific_candidate_approvals WHERE run_id = $1 ORDER BY requested_at, id", [runId]),
    query("SELECT * FROM agent_scientific_candidate_approval_events WHERE run_id = $1 ORDER BY sequence", [runId])
  ]);
  return { approvals: approvals.rows.map(mapApproval), events: events.rows.map(mapEvent) };
}
