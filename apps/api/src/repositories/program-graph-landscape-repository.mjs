import crypto from "node:crypto";
import { query, withTransaction } from "./database.mjs";
import {PROGRAM_GRAPH_LANDSCAPE_VERSION,PROGRAM_GRAPH_LANDSCAPE_VERIFIER_VERSION} from '@auto-r/agent';

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();
function stableValue(value) { if (Array.isArray(value)) return value.map(stableValue); if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, stableValue(child)])); return value; }
const hash = (value) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex")}`;

function mapDecision(row) {
  if (!row?.decision_id) return null;
  return { id: row.decision_id, sequence: Number(row.decision_sequence), summaryId: row.id, programId: row.program_id, decision: row.decision, expectedSummaryHash: row.expected_summary_hash, expectedVerificationHash: row.expected_verification_hash, reason: row.decision_reason, researcherConfirmed: row.decision_researcher_confirmed, decisionHash: row.decision_hash, createdBy: row.decision_created_by, createdAt: iso(row.decision_created_at) };
}

function mapSummary(row) {
  const decision = mapDecision(row);
  const requiresRefresh=row.summary?.version!==PROGRAM_GRAPH_LANDSCAPE_VERSION||row.verification?.verifierVersion!==PROGRAM_GRAPH_LANDSCAPE_VERIFIER_VERSION;
  return { requiresRefresh, id: row.id, sequence: Number(row.sequence), programId: row.program_id, projectIds: row.project_ids, informationCutoff: iso(row.information_cutoff), nodeIds: row.node_ids, edgeIds: row.edge_ids, sourceRefs: row.source_refs, snapshot: row.snapshot, snapshotHash: row.snapshot_hash, summary: row.summary, summaryHash: row.summary_hash, verification: row.verification, verificationHash: row.verification_hash, status: row.status, effectiveStatus: decision?.decision || row.status, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, createdAt: iso(row.created_at), decision };
}

const summarySelect = `SELECT summary.*,
  decision.id AS decision_id, decision.sequence AS decision_sequence,
  decision.decision, decision.expected_summary_hash,
  decision.expected_verification_hash, decision.reason AS decision_reason,
  decision.researcher_confirmed AS decision_researcher_confirmed,
  decision.decision_hash, decision.created_by AS decision_created_by,
  decision.created_at AS decision_created_at
 FROM agent_program_graph_landscape_summaries summary
 LEFT JOIN agent_program_graph_landscape_decisions decision ON decision.summary_id = summary.id`;

export async function createProgramGraphLandscapeSummary({ programId, projectIds, informationCutoff, candidate, verification, reason, createdBy = "harness", idempotencyKey }) {
  if (verification.status !== "passed" || verification.candidateSummaryHash !== candidate.summaryHash) throw new Error("Program Graph Landscape requires passing independent Verification");
  const existing = await query(`${summarySelect} WHERE summary.idempotency_key = $1`, [idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].summary_hash !== candidate.summaryHash || existing.rows[0].program_id !== programId) throw new Error("Program Graph Landscape idempotency conflict");
    return mapSummary(existing.rows[0]);
  }
  const result = await query(
    `INSERT INTO agent_program_graph_landscape_summaries (
      id, program_id, project_ids, information_cutoff, node_ids, edge_ids,
      source_refs, snapshot, snapshot_hash, summary, summary_hash,
      verification, verification_hash, status, reason, researcher_confirmed,
      created_by, idempotency_key
    ) VALUES ($1, $2, $3::jsonb, $4, $5::jsonb, $6::jsonb, $7::jsonb,
      $8::jsonb, $9, $10::jsonb, $11, $12::jsonb, $13, 'awaiting-review',
      $14, TRUE, $15, $16) RETURNING *`,
    [makeId("PGLS"), programId, JSON.stringify(projectIds), informationCutoff,
      JSON.stringify(candidate.snapshot.nodes.map((node) => node.id)), JSON.stringify(candidate.snapshot.edges.map((edge) => edge.id)),
      JSON.stringify(candidate.summary.sourceRefs), JSON.stringify(candidate.snapshot), candidate.snapshotHash,
      JSON.stringify(candidate.summary), candidate.summaryHash, JSON.stringify(verification), verification.verificationHash,
      reason, createdBy, idempotencyKey]
  );
  return mapSummary(result.rows[0]);
}

export async function getProgramGraphLandscapeSummary(summaryId) {
  const result = await query(`${summarySelect} WHERE summary.id = $1`, [summaryId]);
  if (!result.rowCount) throw new Error("Program Graph Landscape Summary not found");
  return mapSummary(result.rows[0]);
}

export async function listProgramGraphLandscapeSummaries(programId) {
  const result = await query(`${summarySelect} WHERE summary.program_id = $1 ORDER BY summary.sequence DESC`, [programId]);
  return result.rows.map(mapSummary);
}

export async function decideProgramGraphLandscapeSummary({ summaryId, decision, expectedSummaryHash, expectedVerificationHash, reason, createdBy = "researcher", idempotencyKey }) {
  let stored;
  await withTransaction(async (client) => {
    const summary = await client.query("SELECT * FROM agent_program_graph_landscape_summaries WHERE id = $1 FOR SHARE", [summaryId]);
    if (!summary.rowCount) throw new Error("Program Graph Landscape Summary not found");
    if (summary.rows[0].summary_hash !== expectedSummaryHash || summary.rows[0].verification_hash !== expectedVerificationHash || summary.rows[0].verification?.status !== "passed") throw new Error("Program Graph Landscape decision binding is stale or invalid");
    const existing = await client.query("SELECT * FROM agent_program_graph_landscape_decisions WHERE summary_id = $1 OR idempotency_key = $2", [summaryId, idempotencyKey]);
    const decisionHash = hash({ summaryId, decision, expectedSummaryHash, expectedVerificationHash, reason, researcherConfirmed: true });
    if (existing.rowCount) {
      if (existing.rows[0].decision_hash !== decisionHash) throw new Error("Program Graph Landscape already has a terminal decision");
      stored = existing.rows[0]; return;
    }
    if(decision==='approved'&&(summary.rows[0].summary?.version!==PROGRAM_GRAPH_LANDSCAPE_VERSION||summary.rows[0].verification?.verifierVersion!==PROGRAM_GRAPH_LANDSCAPE_VERIFIER_VERSION))throw new Error('Graph summary uses an older interpretation policy; generate a current summary before approval.');
    const result = await client.query(
      `INSERT INTO agent_program_graph_landscape_decisions (
        id, summary_id, program_id, decision, expected_summary_hash,
        expected_verification_hash, reason, researcher_confirmed,
        decision_hash, created_by, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE, $8, $9, $10) RETURNING *`,
      [makeId("PGLD"), summaryId, summary.rows[0].program_id, decision, expectedSummaryHash, expectedVerificationHash, reason, decisionHash, createdBy, idempotencyKey]
    );
    stored = result.rows[0];
  });
  return getProgramGraphLandscapeSummary(summaryId);
}
