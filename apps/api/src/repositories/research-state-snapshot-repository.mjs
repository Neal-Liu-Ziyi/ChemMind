import crypto from "node:crypto";
import { query } from "./database.mjs";

const makeId = (prefix) => `${prefix}-${crypto.randomUUID()}`;
const iso = (value) => value == null ? null : new Date(value).toISOString();

function mapSnapshot(row) {
  return { id: row.id, sequence: Number(row.sequence), runId: row.run_id, projectId: row.project_id, programId: row.program_id, snapshotVersion: row.snapshot_version, runStateVersion: Number(row.run_state_version), runStatus: row.run_status, researchBriefId: row.research_brief_id, researchBriefVersion: Number(row.research_brief_version), contextManifestId: row.context_manifest_id, checkpointId: row.checkpoint_id, checkpointHash: row.checkpoint_hash, sourceLedgerHash: row.source_ledger_hash, snapshot: row.snapshot, snapshotHash: row.snapshot_hash, rawPayloadIncluded: row.raw_payload_included, hiddenReasoningIncluded: row.hidden_reasoning_included, authoritativeFactsCopied: row.authoritative_facts_copied, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

function mapCompaction(row) {
  return { id: row.id, sequence: Number(row.sequence), runId: row.run_id, projectId: row.project_id, researchStateSnapshotId: row.research_state_snapshot_id, researchStateSnapshotHash: row.research_state_snapshot_hash, checkpointId: row.checkpoint_id, checkpointHash: row.checkpoint_hash, contextManifestId: row.context_manifest_id, contextHash: row.context_hash, providerProfileId: row.provider_profile_id, providerProfileVersion: Number(row.provider_profile_version), providerProfileHash: row.provider_profile_hash, providerSessionRefHash: row.provider_session_ref_hash, providerCompactionRefHash: row.provider_compaction_ref_hash, summaryHash: row.summary_hash, tokensBefore: Number(row.tokens_before), tokensAfter: Number(row.tokens_after), receiptVersion: row.receipt_version, receipt: row.receipt, compactionHash: row.compaction_hash, continuationOnly: row.continuation_only, platformSummaryAuthoritative: row.platform_summary_authoritative, summaryContentStored: row.summary_content_stored, rawConversationIncluded: row.raw_conversation_included, oldAuthorityReusable: row.old_authority_reusable, reason: row.reason, researcherConfirmed: row.researcher_confirmed, createdBy: row.created_by, idempotencyKey: row.idempotency_key, createdAt: iso(row.created_at) };
}

export async function getResearchStateSnapshot(snapshotId) {
  const result = await query("SELECT * FROM agent_research_state_snapshots WHERE id = $1", [snapshotId]);
  if (!result.rowCount) throw new Error("Research State Snapshot not found");
  return mapSnapshot(result.rows[0]);
}

export async function listRunResearchStateSnapshots(runId) {
  const result = await query("SELECT * FROM agent_research_state_snapshots WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapSnapshot);
}

export async function createResearchStateSnapshotRecord(input) {
  const existing = await query("SELECT * FROM agent_research_state_snapshots WHERE idempotency_key = $1", [input.idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].run_id !== input.runId || existing.rows[0].snapshot_hash !== input.snapshotHash) throw new Error("Research State Snapshot idempotency conflict");
    return { snapshot: mapSnapshot(existing.rows[0]), created: false };
  }
  const result = await query(
    `INSERT INTO agent_research_state_snapshots (
      id, run_id, project_id, program_id, snapshot_version, run_state_version,
      run_status, research_brief_id, research_brief_version,
      context_manifest_id, checkpoint_id, checkpoint_hash, source_ledger_hash,
      snapshot, snapshot_hash, raw_payload_included, hidden_reasoning_included,
      authoritative_facts_copied, reason, researcher_confirmed, created_by,
      idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
      $14::jsonb, $15, FALSE, FALSE, FALSE, $16, TRUE, 'researcher', $17)
    ON CONFLICT (run_id, run_state_version, checkpoint_id) DO NOTHING RETURNING *`,
    [makeId("RSS"), input.runId, input.projectId, input.programId,
      input.snapshotVersion, input.runStateVersion, input.runStatus,
      input.researchBriefId, input.researchBriefVersion, input.contextManifestId,
      input.checkpointId, input.checkpointHash, input.sourceLedgerHash,
      JSON.stringify(input.snapshot), input.snapshotHash, input.reason,
      input.idempotencyKey]
  );
  if (result.rowCount) return { snapshot: mapSnapshot(result.rows[0]), created: true };
  const bound = await query("SELECT * FROM agent_research_state_snapshots WHERE run_id = $1 AND run_state_version = $2 AND checkpoint_id = $3", [input.runId, input.runStateVersion, input.checkpointId]);
  if (!bound.rowCount || bound.rows[0].snapshot_hash !== input.snapshotHash) throw new Error("Run state/Checkpoint already has another Research State Snapshot");
  return { snapshot: mapSnapshot(bound.rows[0]), created: false };
}

export async function listRunConversationCompactionReceipts(runId) {
  const result = await query("SELECT * FROM agent_conversation_compaction_receipts WHERE run_id = $1 ORDER BY sequence", [runId]);
  return result.rows.map(mapCompaction);
}

export async function createConversationCompactionReceiptRecord(input) {
  const existing = await query("SELECT * FROM agent_conversation_compaction_receipts WHERE idempotency_key = $1", [input.idempotencyKey]);
  if (existing.rowCount) {
    if (existing.rows[0].run_id !== input.runId || existing.rows[0].compaction_hash !== input.compactionHash) throw new Error("Conversation Compaction receipt idempotency conflict");
    return { compaction: mapCompaction(existing.rows[0]), created: false };
  }
  const result = await query(
    `INSERT INTO agent_conversation_compaction_receipts (
      id, run_id, project_id, research_state_snapshot_id,
      research_state_snapshot_hash, checkpoint_id, checkpoint_hash,
      context_manifest_id, context_hash, provider_profile_id,
      provider_profile_version, provider_profile_hash, provider_session_ref_hash,
      provider_compaction_ref_hash, summary_hash, tokens_before, tokens_after,
      receipt_version, receipt, compaction_hash, continuation_only,
      platform_summary_authoritative, summary_content_stored,
      raw_conversation_included, old_authority_reusable, reason,
      researcher_confirmed, created_by, idempotency_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
      $14, $15, $16, $17, $18, $19::jsonb, $20, TRUE, FALSE, FALSE, FALSE,
      FALSE, $21, TRUE, 'researcher', $22) RETURNING *`,
    [makeId("CCR"), input.runId, input.projectId,
      input.researchStateSnapshotId, input.researchStateSnapshotHash,
      input.checkpointId, input.checkpointHash, input.contextManifestId,
      input.contextHash, input.providerProfileId, input.providerProfileVersion,
      input.providerProfileHash, input.providerSessionRefHash,
      input.providerCompactionRefHash, input.summaryHash, input.tokensBefore,
      input.tokensAfter, input.receiptVersion, JSON.stringify(input.receipt),
      input.compactionHash, input.reason, input.idempotencyKey]
  );
  return { compaction: mapCompaction(result.rows[0]), created: true };
}
