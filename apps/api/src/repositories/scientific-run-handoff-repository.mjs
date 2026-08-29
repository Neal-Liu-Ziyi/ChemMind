import crypto from "node:crypto";
import { query, withTransaction } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value ? new Date(value).toISOString() : null;

function mapHandoff(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    sourceRunId: row.source_run_id,
    targetRunId: row.target_run_id,
    projectId: row.project_id,
    analysisCandidateId: row.analysis_candidate_id,
    analysisCandidateVersionId: row.analysis_candidate_version_id,
    experimentResultId: row.experiment_result_id,
    suggestedNextAction: row.suggested_next_action,
    researcherInstruction: row.researcher_instruction,
    reason: row.reason,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    createdAt: iso(row.created_at)
  };
}

export async function getScientificRunHandoffByAnalysisVersion(analysisCandidateVersionId) {
  const result = await query(
    "SELECT * FROM agent_scientific_run_handoffs WHERE analysis_candidate_version_id = $1",
    [analysisCandidateVersionId]
  );
  return result.rowCount ? mapHandoff(result.rows[0]) : null;
}

export async function recordScientificRunHandoff({
  sourceRunId,
  targetRunId,
  projectId,
  analysisCandidateId,
  analysisCandidateVersionId,
  experimentResultId,
  suggestedNextAction,
  researcherInstruction,
  reason,
  researcherConfirmed
}) {
  let stored;
  await withTransaction(async (client) => {
    const existing = await client.query(
      "SELECT * FROM agent_scientific_run_handoffs WHERE analysis_candidate_version_id = $1",
      [analysisCandidateVersionId]
    );
    if (existing.rowCount) {
      if (existing.rows[0].target_run_id !== targetRunId || existing.rows[0].researcher_instruction !== researcherInstruction) {
        throw new Error("Scientific Run handoff conflicts with the immutable Analysis Version");
      }
      stored = mapHandoff(existing.rows[0]);
      return;
    }
    const runs = await client.query(
      `SELECT id, project_id, research_brief_id, research_brief_version,
        workflow_protocol_id, workflow_protocol_version, status
       FROM agent_runs WHERE id = ANY($1::text[]) ORDER BY id FOR UPDATE`,
      [[sourceRunId, targetRunId]]
    );
    const source = runs.rows.find((run) => run.id === sourceRunId);
    const target = runs.rows.find((run) => run.id === targetRunId);
    if (!source || !target || source.status !== "completed" || target.status !== "created") throw new Error("Scientific Run handoff requires completed source and new target Runs");
    if (source.project_id !== projectId || target.project_id !== projectId
        || source.research_brief_id !== target.research_brief_id
        || source.research_brief_version !== target.research_brief_version
        || source.workflow_protocol_id !== target.workflow_protocol_id
        || source.workflow_protocol_version !== target.workflow_protocol_version) {
      throw new Error("Scientific Run handoff scope or Protocol binding mismatch");
    }
    const approval = await client.query(
      `SELECT 1 FROM agent_scientific_candidate_approvals
       WHERE run_id = $1 AND candidate_id = $2 AND candidate_version_id = $3
         AND approval_type = 'result-analysis' AND status = 'approved'`,
      [sourceRunId, analysisCandidateId, analysisCandidateVersionId]
    );
    if (!approval.rowCount) throw new Error("Scientific Run handoff requires the approved Analysis Candidate Version");
    const result = await client.query(
      `SELECT 1 FROM experiment_result_records
       WHERE id = $1 AND project_id = $2 AND researcher_confirmed = TRUE`,
      [experimentResultId, projectId]
    );
    if (!result.rowCount) throw new Error("Scientific Run handoff requires the formal confirmed Experiment Result");
    const inserted = await client.query(
      `INSERT INTO agent_scientific_run_handoffs (
        id, source_run_id, target_run_id, project_id, analysis_candidate_id,
        analysis_candidate_version_id, experiment_result_id, suggested_next_action,
        researcher_instruction, reason, researcher_confirmed
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING *`,
      [makeId("SRH"), sourceRunId, targetRunId, projectId, analysisCandidateId,
        analysisCandidateVersionId, experimentResultId, suggestedNextAction,
        researcherInstruction, reason, researcherConfirmed]
    );
    await client.query(
      `UPDATE agent_runs
       SET proposed_state = proposed_state || $2::jsonb,
           verified_state = verified_state || $3::jsonb,
           state_version = state_version + 1, updated_at = NOW()
       WHERE id = $1`,
      [targetRunId,
        JSON.stringify({ predecessorRunId: sourceRunId, analysisCandidateVersionId, experimentResultId, suggestedNextAction }),
        JSON.stringify({ scientificHandoffVerified: true, sourceRunTerminal: true, researcherConfirmed: true })]
    );
    stored = mapHandoff(inserted.rows[0]);
  });
  return stored;
}

export async function listRunScientificHandoffs(runId) {
  const result = await query(
    `SELECT * FROM agent_scientific_run_handoffs
     WHERE source_run_id = $1 OR target_run_id = $1 ORDER BY sequence`,
    [runId]
  );
  return result.rows.map(mapHandoff);
}
