import crypto from "node:crypto";
import { query, withTransaction } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value ? new Date(value).toISOString() : null;

function mapBranch(row) {
  return { id: row.id, sequence: Number(row.sequence), runId: row.run_id, parentStepId: row.parent_step_id, parentContextManifestId: row.parent_context_manifest_id, branchItemId: row.branch_item_id, agentId: row.agent_id, roleId: row.role_id, objective: row.objective, task: row.task, taskHash: row.task_hash, status: row.status, idempotencyKey: row.idempotency_key, createdBy: row.created_by, createdAt: iso(row.created_at), updatedAt: iso(row.updated_at) };
}

function mapReturn(row) {
  return { id: row.id, sequence: Number(row.sequence), branchId: row.branch_id, runId: row.run_id, status: row.status, returnArtifact: row.return_artifact, returnHash: row.return_hash, verified: row.verified, createdBy: row.created_by, createdAt: iso(row.created_at) };
}

function mapFold(row) {
  return { id: row.id, sequence: Number(row.sequence), branchId: row.branch_id, branchReturnId: row.branch_return_id, runId: row.run_id, parentContextManifestId: row.parent_context_manifest_id, foldVersion: row.fold_version, snapshot: row.snapshot, foldHash: row.fold_hash, preservationContractHash: row.preservation_contract_hash, createdBy: row.created_by, createdAt: iso(row.created_at) };
}

function mapEvent(row) {
  return { id: row.id, sequence: Number(row.sequence), branchId: row.branch_id, runId: row.run_id, eventType: row.event_type, fromStatus: row.from_status, toStatus: row.to_status, payload: row.payload, actorType: row.actor_type, createdAt: iso(row.created_at) };
}

async function insertEvent(client, branch, { eventType, fromStatus, toStatus, payload = {}, actorType }) {
  await client.query(
    `INSERT INTO agent_context_branch_events (
      id, branch_id, run_id, event_type, from_status, to_status, payload, actor_type
    ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
    [makeId("CBE"), branch.id, branch.runId || branch.run_id, eventType, fromStatus, toStatus, JSON.stringify(payload), actorType]
  );
}

export async function createContextBranchRecord({ runId, parentStepId, parentContextManifestId, branchItemId, agentId, roleId, objective, task, taskHash, idempotencyKey, createdBy = "harness" }) {
  const existing = await query("SELECT * FROM agent_context_branches WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].task_hash !== taskHash) throw new Error("Context Branch idempotency key conflicts with its Task");
    return { branch: mapBranch(existing.rows[0]), created: false };
  }
  let branch;
  await withTransaction(async (client) => {
    const id = makeId("CBR");
    const result = await client.query(
      `INSERT INTO agent_context_branches (
        id, run_id, parent_step_id, parent_context_manifest_id, branch_item_id,
        agent_id, role_id, objective, task, task_hash, status,
        idempotency_key, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10,
        'planned', $11, $12) RETURNING *`,
      [id, runId, parentStepId, parentContextManifestId, branchItemId, agentId,
        roleId, objective, JSON.stringify(task), taskHash, idempotencyKey, createdBy]
    );
    branch = mapBranch(result.rows[0]);
    await insertEvent(client, branch, { eventType: "planned", fromStatus: null, toStatus: "planned", payload: { taskHash, branchItemId }, actorType: "harness" });
  });
  return { branch, created: true };
}

export async function recordContextBranchReturn({ branchId, returnArtifact, returnHash, status, verified, createdBy = "worker" }) {
  let stored;
  await withTransaction(async (client) => {
    const branchResult = await client.query("SELECT * FROM agent_context_branches WHERE id = $1 FOR UPDATE", [branchId]);
    if (!branchResult.rowCount) throw new Error("Context Branch not found");
    const branch = mapBranch(branchResult.rows[0]);
    const existing = await client.query("SELECT * FROM agent_context_branch_returns WHERE branch_id = $1", [branchId]);
    if (existing.rowCount) {
      if (existing.rows[0].return_hash !== returnHash) throw new Error("Context Branch already has a different Return");
      stored = mapReturn(existing.rows[0]);
      return;
    }
    if (!['planned', 'running'].includes(branch.status)) throw new Error("Context Branch cannot accept a Return in its current state");
    if (branch.status === "planned") {
      await client.query("UPDATE agent_context_branches SET status = 'running', updated_at = NOW() WHERE id = $1", [branchId]);
      await insertEvent(client, branch, { eventType: "started", fromStatus: "planned", toStatus: "running", payload: { taskHash: branch.taskHash }, actorType: "harness" });
    }
    const result = await client.query(
      `INSERT INTO agent_context_branch_returns (
        id, branch_id, run_id, status, return_artifact, return_hash, verified, created_by
      ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8) RETURNING *`,
      [makeId("CBT"), branchId, branch.runId, status, JSON.stringify(returnArtifact), returnHash, verified, createdBy]
    );
    const nextStatus = status === "failed" ? "failed" : "returned";
    await client.query("UPDATE agent_context_branches SET status = $2, updated_at = NOW() WHERE id = $1", [branchId, nextStatus]);
    await insertEvent(client, branch, { eventType: status === "failed" ? "failed" : "returned", fromStatus: "running", toStatus: nextStatus, payload: { returnHash, verified }, actorType: createdBy === "researcher" ? "researcher" : "worker" });
    stored = mapReturn(result.rows[0]);
  });
  return stored;
}

export async function foldContextBranchRecord({ branchId, branchReturnId, runId, parentContextManifestId, foldVersion, snapshot, foldHash, preservationContractHash, createdBy = "harness" }) {
  let stored;
  await withTransaction(async (client) => {
    const branchResult = await client.query("SELECT * FROM agent_context_branches WHERE id = $1 AND run_id = $2 FOR UPDATE", [branchId, runId]);
    if (!branchResult.rowCount) throw new Error("Context Branch not found");
    const branch = mapBranch(branchResult.rows[0]);
    const existing = await client.query("SELECT * FROM agent_context_folds WHERE branch_id = $1", [branchId]);
    if (existing.rowCount) {
      if (existing.rows[0].fold_hash !== foldHash) throw new Error("Context Branch already has a different Fold");
      stored = mapFold(existing.rows[0]);
      return;
    }
    if (branch.status !== "returned") throw new Error("Context Branch must have a verified Return before folding");
    const returned = await client.query("SELECT * FROM agent_context_branch_returns WHERE id = $1 AND branch_id = $2 AND verified = TRUE", [branchReturnId, branchId]);
    if (!returned.rowCount) throw new Error("Verified Context Branch Return not found");
    const result = await client.query(
      `INSERT INTO agent_context_folds (
        id, branch_id, branch_return_id, run_id, parent_context_manifest_id,
        fold_version, snapshot, fold_hash, preservation_contract_hash, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10)
      RETURNING *`,
      [makeId("CFD"), branchId, branchReturnId, runId, parentContextManifestId,
        foldVersion, JSON.stringify(snapshot), foldHash, preservationContractHash, createdBy]
    );
    await client.query("UPDATE agent_context_branches SET status = 'folded', updated_at = NOW() WHERE id = $1", [branchId]);
    await insertEvent(client, branch, { eventType: "folded", fromStatus: "returned", toStatus: "folded", payload: { foldHash, branchReturnId }, actorType: "harness" });
    stored = mapFold(result.rows[0]);
  });
  return stored;
}

export async function getContextBranch(branchId) {
  const [branch, returned, fold, events] = await Promise.all([
    query("SELECT * FROM agent_context_branches WHERE id = $1", [branchId]),
    query("SELECT * FROM agent_context_branch_returns WHERE branch_id = $1", [branchId]),
    query("SELECT * FROM agent_context_folds WHERE branch_id = $1", [branchId]),
    query("SELECT * FROM agent_context_branch_events WHERE branch_id = $1 ORDER BY sequence", [branchId])
  ]);
  if (!branch.rowCount) throw new Error("Context Branch not found");
  return { ...mapBranch(branch.rows[0]), returnRecord: returned.rowCount ? mapReturn(returned.rows[0]) : null, fold: fold.rowCount ? mapFold(fold.rows[0]) : null, events: events.rows.map(mapEvent) };
}

export async function listRunContextBranches(runId) {
  const result = await query("SELECT id FROM agent_context_branches WHERE run_id = $1 ORDER BY sequence", [runId]);
  return Promise.all(result.rows.map((row) => getContextBranch(row.id)));
}

export async function listRunContextFolds(runId) {
  const result = await query("SELECT * FROM agent_context_folds WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapFold);
}
