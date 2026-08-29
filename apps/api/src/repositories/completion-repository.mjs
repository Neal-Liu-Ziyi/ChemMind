import crypto from "node:crypto";
import { query, withTransaction } from "./database.mjs";
import { assertWorkflowTransition, getWorkflowProtocol } from "@auto-r/agent";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function mapCompletion(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    projectId: row.project_id,
    completionVersion: row.completion_version,
    eligible: row.eligible,
    outcome: row.outcome,
    reasons: row.reasons,
    unresolvedRequirementIds: row.unresolved_requirement_ids,
    pendingApprovalIds: row.pending_approval_ids,
    unresolvedFindingCount: Number(row.unresolved_finding_count),
    activeResources: Number(row.active_resources),
    outcomeRecordPresent: row.outcome_record_present,
    completionHash: row.completion_hash,
    reason: row.reason,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

function mapEpisode(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    projectId: row.project_id,
    packageVersion: row.package_version,
    manifest: row.manifest,
    manifestHash: row.manifest_hash,
    completionHash: row.completion_hash,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

export async function listRunCompletions(runId) {
  const result = await query("SELECT * FROM agent_completion_records WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapCompletion);
}

export async function listRunEpisodePackages(runId) {
  const result = await query("SELECT * FROM agent_episode_packages WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapEpisode);
}

export async function getEpisodePackage(episodeId) {
  const result = await query("SELECT * FROM agent_episode_packages WHERE id = $1", [episodeId]);
  if (!result.rowCount) throw new Error("Episode Package not found");
  return mapEpisode(result.rows[0]);
}

export async function listProjectEpisodePackages(projectId) {
  const result = await query("SELECT * FROM agent_episode_packages WHERE project_id = $1 ORDER BY sequence DESC", [projectId]);
  return result.rows.map(mapEpisode);
}

export async function createCompletionRecord({ runId, projectId, completionVersion, eligible, outcome, reasons, unresolvedRequirementIds, pendingApprovalIds, unresolvedFindingCount, activeResources, outcomeRecordPresent, completionHash, reason, createdBy = "harness", idempotencyKey }) {
  const existing = await query("SELECT * FROM agent_completion_records WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].run_id !== runId || existing.rows[0].completion_hash !== completionHash) throw new Error("Completion idempotency key was used with different input");
    return { completion: mapCompletion(existing.rows[0]), created: false };
  }
  const result = await query(
    `INSERT INTO agent_completion_records (
      id, run_id, project_id, completion_version, eligible, outcome, reasons,
      unresolved_requirement_ids, pending_approval_ids, unresolved_finding_count,
      active_resources, outcome_record_present, completion_hash, reason,
      created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10,
      $11, $12, $13, $14, $15, $16)
    RETURNING *`,
    [makeId("CMP"), runId, projectId, completionVersion, eligible, outcome, JSON.stringify(reasons), JSON.stringify(unresolvedRequirementIds), JSON.stringify(pendingApprovalIds), unresolvedFindingCount, activeResources, outcomeRecordPresent, completionHash, reason, createdBy, idempotencyKey]
  );
  return { completion: mapCompletion(result.rows[0]), created: true };
}

export async function createEpisodePackage({ runId, projectId, packageVersion, manifest, manifestHash, completionHash, createdBy = "harness", idempotencyKey }) {
  const existing = await query("SELECT * FROM agent_episode_packages WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].run_id !== runId || existing.rows[0].manifest_hash !== manifestHash) throw new Error("Episode Package idempotency key was used with different input");
    return { episode: mapEpisode(existing.rows[0]), created: false };
  }
  const result = await query(
    `INSERT INTO agent_episode_packages (
      id, run_id, project_id, package_version, manifest, manifest_hash,
      completion_hash, created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9)
    RETURNING *`,
    [makeId("EPI"), runId, projectId, packageVersion, JSON.stringify(manifest), manifestHash, completionHash, createdBy, idempotencyKey]
  );
  return { episode: mapEpisode(result.rows[0]), created: true };
}

export async function finalizeEligibleRunCompletion({ completion, episode }) {
  if (completion.eligible !== true) throw new Error("Only an eligible Completion assessment can finalize a Run");
  let stored;
  await withTransaction(async (client) => {
    const existingCompletion = await client.query(
      "SELECT * FROM agent_completion_records WHERE idempotency_key = $1",
      [completion.idempotencyKey]
    );
    const existingEpisode = await client.query(
      "SELECT * FROM agent_episode_packages WHERE idempotency_key = $1",
      [episode.idempotencyKey]
    );
    if (existingCompletion.rowCount || existingEpisode.rowCount) {
      if (!existingCompletion.rowCount || !existingEpisode.rowCount
          || existingCompletion.rows[0].completion_hash !== completion.completionHash
          || existingEpisode.rows[0].manifest_hash !== episode.manifestHash) {
        throw new Error("Completion finalization idempotency conflict");
      }
      stored = { completion: mapCompletion(existingCompletion.rows[0]), episode: mapEpisode(existingEpisode.rows[0]), created: false };
      return;
    }
    const runResult = await client.query("SELECT * FROM agent_runs WHERE id = $1 FOR UPDATE", [completion.runId]);
    if (!runResult.rowCount) throw new Error("Agent Run not found");
    const run = runResult.rows[0];
    if (["completed", "failed", "cancelled", "unsafe-invalid"].includes(run.status)) throw new Error("Terminal Agent Run cannot be finalized again");
    const protocol = getWorkflowProtocol(run.workflow_protocol_id, run.workflow_protocol_version);
    const transitions = [];
    let state = run.status;
    if (!["waiting-for-researcher", "planned"].includes(state)) {
      throw new Error("Eligible Completion requires a planned or researcher-review Run");
    }
    if (state === "waiting-for-researcher") {
      assertWorkflowTransition(protocol, state, "planned");
      transitions.push({ fromState: state, toState: "planned", reason: "completion-review-confirmed" });
      state = "planned";
    }
    for (const next of ["queued", "leased", "running", "verifying", "completed"]) {
      if (state === next) continue;
      assertWorkflowTransition(protocol, state, next);
      transitions.push({ fromState: state, toState: next, reason: next === "completed" ? "completion-protocol-passed" : `completion-audit-${next}` });
      state = next;
    }
    const completionResult = await client.query(
      `INSERT INTO agent_completion_records (
        id, run_id, project_id, completion_version, eligible, outcome, reasons,
        unresolved_requirement_ids, pending_approval_ids, unresolved_finding_count,
        active_resources, outcome_record_present, completion_hash, reason,
        created_by, idempotency_key
      ) VALUES ($1, $2, $3, $4, TRUE, $5, $6::jsonb, $7::jsonb, $8::jsonb,
        $9, $10, TRUE, $11, $12, 'harness', $13) RETURNING *`,
      [makeId("CMP"), completion.runId, completion.projectId, completion.completionVersion,
        completion.outcome, JSON.stringify(completion.reasons), JSON.stringify(completion.unresolvedRequirementIds),
        JSON.stringify(completion.pendingApprovalIds), completion.unresolvedFindingCount,
        completion.activeResources, completion.completionHash, completion.reason,
        completion.idempotencyKey]
    );
    const episodeResult = await client.query(
      `INSERT INTO agent_episode_packages (
        id, run_id, project_id, package_version, manifest, manifest_hash,
        completion_hash, created_by, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, 'harness', $8)
      RETURNING *`,
      [makeId("EPI"), episode.runId, episode.projectId, episode.packageVersion,
        JSON.stringify(episode.manifest), episode.manifestHash, episode.completionHash,
        episode.idempotencyKey]
    );
    for (const transition of transitions) {
      await client.query(
        `INSERT INTO agent_workflow_transition_events (
          id, run_id, from_state, to_state, reason, actor_type, policy_version
        ) VALUES ($1, $2, $3, $4, $5, 'harness', $6)`,
        [makeId("WFT"), completion.runId, transition.fromState, transition.toState,
          transition.reason, `${run.workflow_protocol_id}@${run.workflow_protocol_version}`]
      );
    }
    await client.query(
      `UPDATE agent_runs
       SET status = 'completed', outcome = $2, state_version = state_version + $3,
           verified_state = verified_state || $4::jsonb,
           updated_at = NOW(), completed_at = NOW()
       WHERE id = $1`,
      [completion.runId, completion.outcome, transitions.length,
        JSON.stringify({ completionProtocolPassed: true, completionHash: completion.completionHash, episodeManifestHash: episode.manifestHash })]
    );
    await client.query(
      `INSERT INTO agent_session_events (id, run_id, event_type, actor_type, payload)
       VALUES ($1, $2, 'run-completed', 'harness', $3::jsonb)`,
      [makeId("ASE"), completion.runId, JSON.stringify({ completionHash: completion.completionHash, episodeManifestHash: episode.manifestHash, outcome: completion.outcome })]
    );
    stored = { completion: mapCompletion(completionResult.rows[0]), episode: mapEpisode(episodeResult.rows[0]), created: true };
  });
  return stored;
}
