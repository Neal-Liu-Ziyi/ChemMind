import crypto from "node:crypto";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function mapEntropy(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    projectId: row.project_id,
    auditVersion: row.audit_version,
    findings: row.findings,
    findingCount: Number(row.finding_count),
    entropyDelta: Number(row.entropy_delta),
    status: row.status,
    highRisk: row.high_risk,
    auditHash: row.audit_hash,
    reason: row.reason,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

function mapIntervention(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    projectId: row.project_id,
    stepId: row.step_id,
    interventionVersion: row.intervention_version,
    interventionType: row.intervention_type,
    reason: row.reason,
    avoidable: row.avoidable,
    burdenLevel: Number(row.burden_level),
    burdenMinutes: Number(row.burden_minutes),
    harnessGap: row.harness_gap,
    changedResourceIds: row.changed_resource_ids,
    interventionHash: row.intervention_hash,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

export async function listRunEntropyAudits(runId) {
  const result = await query("SELECT * FROM agent_entropy_audits WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapEntropy);
}

export async function listRunHumanInterventions(runId) {
  const result = await query("SELECT * FROM agent_human_interventions WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapIntervention);
}

export async function createAgentEntropyAudit({ runId, projectId, auditVersion, findings, findingCount, entropyDelta, status, highRisk, auditHash, reason, createdBy = "harness", idempotencyKey }) {
  const existing = await query("SELECT * FROM agent_entropy_audits WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].run_id !== runId || existing.rows[0].audit_hash !== auditHash) throw new Error("Entropy Audit idempotency key was used with different input");
    return { audit: mapEntropy(existing.rows[0]), created: false };
  }
  const result = await query(
    `INSERT INTO agent_entropy_audits (
      id, run_id, project_id, audit_version, findings, finding_count,
      entropy_delta, status, high_risk, audit_hash, reason,
      researcher_confirmed, created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11, TRUE, $12, $13)
    RETURNING *`,
    [makeId("ENT"), runId, projectId, auditVersion, JSON.stringify(findings), findingCount, entropyDelta, status, highRisk, auditHash, reason, createdBy, idempotencyKey]
  );
  return { audit: mapEntropy(result.rows[0]), created: true };
}

export async function createAgentHumanIntervention({ runId, projectId, stepId = null, interventionVersion, interventionType, reason, avoidable, burdenLevel, burdenMinutes, harnessGap = null, changedResourceIds = [], interventionHash, createdBy = "researcher", idempotencyKey }) {
  const existing = await query("SELECT * FROM agent_human_interventions WHERE idempotency_key = $1", [idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].run_id !== runId || existing.rows[0].intervention_hash !== interventionHash) throw new Error("Human Intervention idempotency key was used with different input");
    return { intervention: mapIntervention(existing.rows[0]), created: false };
  }
  const result = await query(
    `INSERT INTO agent_human_interventions (
      id, run_id, project_id, step_id, intervention_version, intervention_type,
      reason, avoidable, burden_level, burden_minutes, harness_gap,
      changed_resource_ids, intervention_hash, researcher_confirmed, created_by,
      idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13, TRUE, $14, $15)
    RETURNING *`,
    [makeId("INT"), runId, projectId, stepId, interventionVersion, interventionType, reason, avoidable, burdenLevel, burdenMinutes, harnessGap, JSON.stringify(changedResourceIds), interventionHash, createdBy, idempotencyKey]
  );
  return { intervention: mapIntervention(result.rows[0]), created: true };
}
