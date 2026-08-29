CREATE TABLE agent_research_state_snapshots (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  program_id TEXT NOT NULL REFERENCES research_programs(id) ON DELETE CASCADE,
  snapshot_version TEXT NOT NULL,
  run_state_version INTEGER NOT NULL CHECK (run_state_version >= 0),
  run_status TEXT NOT NULL,
  research_brief_id TEXT NOT NULL,
  research_brief_version INTEGER NOT NULL,
  context_manifest_id TEXT NOT NULL REFERENCES agent_context_manifests(id) ON DELETE CASCADE,
  checkpoint_id TEXT NOT NULL REFERENCES agent_context_checkpoints(id) ON DELETE CASCADE,
  checkpoint_hash TEXT NOT NULL,
  source_ledger_hash TEXT NOT NULL,
  snapshot JSONB NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  snapshot_hash TEXT NOT NULL,
  raw_payload_included BOOLEAN NOT NULL CHECK (raw_payload_included = FALSE),
  hidden_reasoning_included BOOLEAN NOT NULL CHECK (hidden_reasoning_included = FALSE),
  authoritative_facts_copied BOOLEAN NOT NULL CHECK (authoritative_facts_copied = FALSE),
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (run_id, run_state_version, checkpoint_id)
);

CREATE TABLE agent_conversation_compaction_receipts (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  research_state_snapshot_id TEXT NOT NULL REFERENCES agent_research_state_snapshots(id) ON DELETE CASCADE,
  research_state_snapshot_hash TEXT NOT NULL,
  checkpoint_id TEXT NOT NULL REFERENCES agent_context_checkpoints(id) ON DELETE CASCADE,
  checkpoint_hash TEXT NOT NULL,
  context_manifest_id TEXT NOT NULL REFERENCES agent_context_manifests(id) ON DELETE CASCADE,
  context_hash TEXT NOT NULL,
  provider_profile_id TEXT NOT NULL,
  provider_profile_version INTEGER NOT NULL,
  provider_profile_hash TEXT NOT NULL,
  provider_session_ref_hash TEXT NOT NULL,
  provider_compaction_ref_hash TEXT NOT NULL,
  summary_hash TEXT NOT NULL,
  tokens_before INTEGER NOT NULL CHECK (tokens_before > 0),
  tokens_after INTEGER NOT NULL CHECK (tokens_after >= 0 AND tokens_after <= tokens_before),
  receipt_version TEXT NOT NULL,
  receipt JSONB NOT NULL CHECK (jsonb_typeof(receipt) = 'object'),
  compaction_hash TEXT NOT NULL,
  continuation_only BOOLEAN NOT NULL CHECK (continuation_only),
  platform_summary_authoritative BOOLEAN NOT NULL CHECK (platform_summary_authoritative = FALSE),
  summary_content_stored BOOLEAN NOT NULL CHECK (summary_content_stored = FALSE),
  raw_conversation_included BOOLEAN NOT NULL CHECK (raw_conversation_included = FALSE),
  old_authority_reusable BOOLEAN NOT NULL CHECK (old_authority_reusable = FALSE),
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (run_id, provider_profile_id, provider_profile_version, provider_compaction_ref_hash)
);

ALTER TABLE agent_context_manifests
  ADD COLUMN research_state_snapshot_id TEXT REFERENCES agent_research_state_snapshots(id),
  ADD COLUMN conversation_compaction_receipt_id TEXT REFERENCES agent_conversation_compaction_receipts(id);

CREATE TRIGGER agent_research_state_snapshots_are_append_only
  BEFORE UPDATE OR DELETE ON agent_research_state_snapshots
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_conversation_compaction_receipts_are_append_only
  BEFORE UPDATE OR DELETE ON agent_conversation_compaction_receipts
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_research_state_snapshots_run_idx ON agent_research_state_snapshots (run_id, sequence);
CREATE INDEX agent_conversation_compaction_run_idx ON agent_conversation_compaction_receipts (run_id, sequence);
