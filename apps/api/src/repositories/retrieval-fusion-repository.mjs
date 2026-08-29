import crypto from "node:crypto";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function mapAudit(row) {
  return {
    id: row.id,
    sequence: Number(row.sequence),
    runId: row.run_id,
    projectId: row.project_id,
    programId: row.program_id,
    agentId: row.agent_id,
    roleId: row.role_id,
    informationCutoff: iso(row.information_cutoff),
    queryHash: row.query_hash,
    channels: row.channels,
    channelCandidateCounts: row.channel_candidate_counts,
    weights: row.weights,
    rankConstant: Number(row.rank_constant),
    maxResults: Number(row.max_results),
    candidateIds: row.candidate_ids,
    fusedCandidates: row.fused_candidates,
    sourceRefs: row.source_refs,
    fusionHash: row.fusion_hash,
    reason: row.reason,
    researcherConfirmed: row.researcher_confirmed,
    createdBy: row.created_by,
    idempotencyKey: row.idempotency_key,
    createdAt: iso(row.created_at)
  };
}

export async function listRunRetrievalFusionAudits(runId) {
  const result = await query("SELECT * FROM agent_retrieval_fusion_audits WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapAudit);
}

export async function getRetrievalFusionAuditByIdempotencyKey(idempotencyKey) {
  if (!idempotencyKey) return null;
  const result = await query("SELECT * FROM agent_retrieval_fusion_audits WHERE idempotency_key = $1", [idempotencyKey]);
  return result.rowCount ? mapAudit(result.rows[0]) : null;
}

export async function createRetrievalFusionAudit({ runId, projectId, programId, agentId, roleId, informationCutoff, queryHash, channels, channelCandidateCounts, weights, rankConstant, maxResults, candidateIds, fusedCandidates, sourceRefs, fusionHash, reason, createdBy = "harness", idempotencyKey }) {
  const existing = await getRetrievalFusionAuditByIdempotencyKey(idempotencyKey);
  if (existing) {
    if (existing.runId !== runId || existing.fusionHash !== fusionHash || existing.queryHash !== queryHash) throw new Error("Retrieval Fusion Audit idempotency key was used with different input");
    return { audit: existing, created: false };
  }
  const result = await query(
    `INSERT INTO agent_retrieval_fusion_audits (
      id, run_id, project_id, program_id, agent_id, role_id,
      information_cutoff, query_hash, channels, channel_candidate_counts,
      weights, rank_constant, max_results, candidate_ids, fused_candidates,
      source_refs, fusion_hash, reason, researcher_confirmed, created_by,
      idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb,
      $11::jsonb, $12, $13, $14::jsonb, $15::jsonb, $16::jsonb, $17, $18,
      TRUE, $19, $20)
    RETURNING *`,
    [makeId("RFA"), runId, projectId, programId, agentId, roleId,
      informationCutoff, queryHash, JSON.stringify(channels), JSON.stringify(channelCandidateCounts),
      JSON.stringify(weights), rankConstant, maxResults, JSON.stringify(candidateIds), JSON.stringify(fusedCandidates),
      JSON.stringify(sourceRefs), fusionHash, reason, createdBy, idempotencyKey]
  );
  return { audit: mapAudit(result.rows[0]), created: true };
}
