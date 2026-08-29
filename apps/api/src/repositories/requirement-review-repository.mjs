import crypto from "node:crypto";
import { query, withTransaction } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value ? new Date(value).toISOString() : null;

function mapRequirement(row) {
  return {
    id: row.id,
    runId: row.run_id,
    requirementType: row.requirement_type,
    statement: row.statement,
    verificationMethod: row.verification_method,
    expected: row.expected,
    evidenceArtifactIds: row.evidence_artifact_ids,
    evidenceCandidateVersionIds: row.evidence_candidate_version_ids || [],
    status: row.status,
    verifiedBy: row.verified_by,
    limitations: row.limitations,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at)
  };
}

function mapEvent(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    requirementId: row.requirement_id,
    fromStatus: row.from_status,
    toStatus: row.to_status,
    reason: row.reason,
    evidenceArtifactIds: row.evidence_artifact_ids,
    evidenceCandidateVersionIds: row.evidence_candidate_version_ids || [],
    actorType: row.actor_type,
    researcherConfirmed: row.researcher_confirmed,
    createdAt: iso(row.created_at)
  };
}

export async function reconcileWorkflowRequirementsWithClient(client, runId) {
  const stages = await client.query(
    "SELECT * FROM agent_workflow_stage_instances WHERE run_id = $1 ORDER BY stage_index FOR UPDATE",
    [runId]
  );
  if (!stages.rowCount || stages.rows.some((stage) => stage.status !== "completed")) return [];
  const evidenceArtifactIds = [...new Set(stages.rows.flatMap((stage) => stage.artifact_ids || []))];
  const evidenceCandidateVersionIds = [...new Set(stages.rows.flatMap((stage) => stage.candidate_version_ids || []))];
  const requirements = await client.query(
    `SELECT * FROM agent_requirements
     WHERE run_id = $1 AND requirement_type = 'workflow' AND status = 'pending'
     ORDER BY created_at, id FOR UPDATE`,
    [runId]
  );
  const reconciled = [];
  for (const requirement of requirements.rows) {
    await client.query(
      `UPDATE agent_requirements
       SET status = 'verified', verified_by = 'workflow-stage-runtime',
           evidence_artifact_ids = $3::jsonb,
           evidence_candidate_version_ids = $4::jsonb,
           limitations = '[]'::jsonb, updated_at = NOW()
       WHERE id = $1 AND run_id = $2`,
      [requirement.id, runId, JSON.stringify(evidenceArtifactIds), JSON.stringify(evidenceCandidateVersionIds)]
    );
    const event = await client.query(
      `INSERT INTO agent_requirement_review_events (
        id, run_id, requirement_id, from_status, to_status, reason,
        evidence_artifact_ids, evidence_candidate_version_ids, actor_type, researcher_confirmed
      ) VALUES ($1, $2, $3, 'pending', 'verified', $4, $5::jsonb,
        $6::jsonb, 'harness', FALSE) RETURNING *`,
      [makeId("RRE"), runId, requirement.id,
        "All pinned Workflow Stages completed through their Artifact/Candidate Verifier and approval gates.",
        JSON.stringify(evidenceArtifactIds), JSON.stringify(evidenceCandidateVersionIds)]
    );
    reconciled.push(mapEvent(event.rows[0]));
  }
  return reconciled;
}

export async function decideRunRequirement({ runId, requirementId, expectedCurrentStatus, status, reason, evidenceArtifactIds, evidenceCandidateVersionIds, researcherConfirmed }) {
  await withTransaction(async (client) => {
    const stages = await client.query(
      "SELECT status FROM agent_workflow_stage_instances WHERE run_id = $1 ORDER BY stage_index FOR SHARE",
      [runId]
    );
    if (stages.rowCount && stages.rows.some((stage) => stage.status !== "completed")) {
      const error = new Error("Requirement review requires every Workflow Stage to be completed");
      error.code = "WORKFLOW_STAGES_INCOMPLETE";
      throw error;
    }
    const result = await client.query(
      "SELECT * FROM agent_requirements WHERE id = $1 AND run_id = $2 FOR UPDATE",
      [requirementId, runId]
    );
    if (!result.rowCount) throw new Error("Run Requirement not found");
    const requirement = result.rows[0];
    if (requirement.status !== expectedCurrentStatus) {
      const error = new Error("Run Requirement changed before this decision");
      error.code = "AGENT_REQUIREMENT_CONFLICT";
      throw error;
    }
    if (status === "verified" && !evidenceArtifactIds.length && !evidenceCandidateVersionIds.length) {
      throw new Error("Verified Requirement requires at least one approved Artifact or Candidate Version reference");
    }
    if (evidenceCandidateVersionIds.length) {
      const candidates = await client.query(
        `SELECT version.id
         FROM agent_candidate_versions version
         JOIN agent_scientific_candidate_approvals approval
           ON approval.candidate_version_id = version.id AND approval.status = 'approved'
         WHERE version.run_id = $1 AND version.id = ANY($2::text[])`,
        [runId, evidenceCandidateVersionIds]
      );
      if (candidates.rowCount !== evidenceCandidateVersionIds.length) {
        throw new Error("Requirement Candidate evidence must reference approved Versions in the same Run");
      }
    }
    if (evidenceArtifactIds.length) {
      const artifacts = await client.query(
        `SELECT id FROM agent_artifacts
         WHERE run_id = $1 AND id = ANY($2::text[]) AND status = 'approved'`,
        [runId, evidenceArtifactIds]
      );
      if (artifacts.rowCount !== evidenceArtifactIds.length) {
        throw new Error("Requirement evidence must reference approved Artifacts in the same Run");
      }
    }
    await client.query(
      `UPDATE agent_requirements
       SET status = $3, verified_by = 'researcher', evidence_artifact_ids = $4::jsonb,
           evidence_candidate_version_ids = $5::jsonb,
           limitations = $6::jsonb, updated_at = NOW()
       WHERE id = $1 AND run_id = $2`,
      [requirementId, runId, status, JSON.stringify(evidenceArtifactIds), JSON.stringify(evidenceCandidateVersionIds), JSON.stringify(status === "limited" ? [reason] : [])]
    );
    await client.query(
      `INSERT INTO agent_requirement_review_events (
        id, run_id, requirement_id, from_status, to_status, reason,
        evidence_artifact_ids, evidence_candidate_version_ids, actor_type, researcher_confirmed
      ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, 'researcher', $9)`,
      [makeId("RRE"), runId, requirementId, expectedCurrentStatus, status,
        reason, JSON.stringify(evidenceArtifactIds), JSON.stringify(evidenceCandidateVersionIds), researcherConfirmed]
    );
  });
  const [requirements, events] = await Promise.all([
    query("SELECT * FROM agent_requirements WHERE run_id = $1 ORDER BY created_at, id", [runId]),
    listRunRequirementReviewEvents(runId)
  ]);
  return { requirements: requirements.rows.map(mapRequirement), events };
}

export async function listRunRequirementReviewEvents(runId) {
  const result = await query(
    "SELECT * FROM agent_requirement_review_events WHERE run_id = $1 ORDER BY sequence",
    [runId]
  );
  return result.rows.map(mapEvent);
}
