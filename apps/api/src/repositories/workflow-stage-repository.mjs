import crypto from "node:crypto";
import { assertWorkflowStageTransition } from "@auto-r/agent";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value ? new Date(value).toISOString() : null;

function mapStage(row) {
  return {
    id: row.id,
    runId: row.run_id,
    protocolId: row.protocol_id,
    protocolVersion: Number(row.protocol_version),
    stageIndex: Number(row.stage_index),
    stageId: row.stage_id,
    primaryRole: row.primary_role,
    outputArtifactType: row.output_artifact_type,
    verificationGate: row.verification_gate,
    researcherApprovalRequired: row.researcher_approval_required,
    status: row.status,
    artifactIds: row.artifact_ids,
    verificationIds: row.verification_ids,
    approvalIds: row.approval_ids,
    stateVersion: Number(row.state_version),
    startedAt: iso(row.started_at),
    completedAt: iso(row.completed_at),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at)
  };
}

function mapEvent(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    stageInstanceId: row.stage_instance_id,
    stageIndex: Number(row.stage_index),
    fromStatus: row.from_status,
    toStatus: row.to_status,
    reason: row.reason,
    actorType: row.actor_type,
    payload: row.payload,
    createdAt: iso(row.created_at)
  };
}

export async function initializeRunWorkflowStagesWithClient(client, { runId, protocolId, protocolVersion, workflowStages }) {
  for (const [stageIndex, stage] of workflowStages.entries()) {
    const stageInstanceId = makeId("WST");
    const status = stageIndex === 0 ? "ready" : "pending";
    await client.query(
      `INSERT INTO agent_workflow_stage_instances (
        id, run_id, protocol_id, protocol_version, stage_index, stage_id,
        primary_role, output_artifact_type, verification_gate,
        researcher_approval_required, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [stageInstanceId, runId, protocolId, protocolVersion, stageIndex, stage.stageId,
        stage.primaryRole, stage.outputArtifactType, stage.verificationGate,
        stage.researcherApproval === true, status]
    );
    await client.query(
      `INSERT INTO agent_workflow_stage_events (
        id, run_id, stage_instance_id, stage_index, from_status, to_status,
        reason, actor_type, payload
      ) VALUES ($1, $2, $3, $4, NULL, $5, 'protocol-stage-instantiated', 'harness', $6::jsonb)`,
      [makeId("WSE"), runId, stageInstanceId, stageIndex, status, JSON.stringify({
        protocolId,
        protocolVersion,
        stageId: stage.stageId,
        outputArtifactType: stage.outputArtifactType,
        verificationGate: stage.verificationGate
      })]
    );
  }
}

export async function transitionRunWorkflowStageWithClient(client, {
  runId,
  stageIndex,
  toStatus,
  reason,
  actorType = "harness",
  artifactIds = [],
  verificationIds = [],
  approvalIds = [],
  allowMissing = false
}) {
  const result = await client.query(
    "SELECT * FROM agent_workflow_stage_instances WHERE run_id = $1 AND stage_index = $2 FOR UPDATE",
    [runId, stageIndex]
  );
  if (!result.rowCount) {
    if (allowMissing) return null;
    throw new Error("Workflow Stage Instance not found");
  }
  const current = result.rows[0];
  assertWorkflowStageTransition(current.status, toStatus);
  const updated = await client.query(
    `UPDATE agent_workflow_stage_instances
     SET status = $3,
         artifact_ids = COALESCE((SELECT jsonb_agg(DISTINCT value) FROM jsonb_array_elements(artifact_ids || $4::jsonb)), '[]'::jsonb),
         verification_ids = COALESCE((SELECT jsonb_agg(DISTINCT value) FROM jsonb_array_elements(verification_ids || $5::jsonb)), '[]'::jsonb),
         approval_ids = COALESCE((SELECT jsonb_agg(DISTINCT value) FROM jsonb_array_elements(approval_ids || $6::jsonb)), '[]'::jsonb),
         state_version = state_version + 1,
         started_at = CASE WHEN started_at IS NULL AND $3 <> 'pending' THEN NOW() ELSE started_at END,
         completed_at = CASE WHEN $3 = 'completed' THEN NOW() ELSE completed_at END,
         updated_at = NOW()
     WHERE run_id = $1 AND stage_index = $2
     RETURNING *`,
    [runId, stageIndex, toStatus, JSON.stringify(artifactIds), JSON.stringify(verificationIds), JSON.stringify(approvalIds)]
  );
  await client.query(
    `INSERT INTO agent_workflow_stage_events (
      id, run_id, stage_instance_id, stage_index, from_status, to_status,
      reason, actor_type, payload
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
    [makeId("WSE"), runId, current.id, stageIndex, current.status, toStatus,
      reason, actorType, JSON.stringify({ artifactIds, verificationIds, approvalIds })]
  );
  return mapStage(updated.rows[0]);
}

export async function listRunWorkflowStages(runId) {
  const [stages, events] = await Promise.all([
    query("SELECT * FROM agent_workflow_stage_instances WHERE run_id = $1 ORDER BY stage_index", [runId]),
    query("SELECT * FROM agent_workflow_stage_events WHERE run_id = $1 ORDER BY sequence", [runId])
  ]);
  return { stages: stages.rows.map(mapStage), events: events.rows.map(mapEvent) };
}
