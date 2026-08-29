CREATE TABLE agent_retrieval_fusion_audits (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  program_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  role_id TEXT NOT NULL,
  information_cutoff TIMESTAMPTZ NOT NULL,
  query_hash TEXT NOT NULL,
  channels JSONB NOT NULL CHECK (jsonb_typeof(channels) = 'array'),
  channel_candidate_counts JSONB NOT NULL CHECK (jsonb_typeof(channel_candidate_counts) = 'object'),
  weights JSONB NOT NULL CHECK (jsonb_typeof(weights) = 'object'),
  rank_constant INTEGER NOT NULL CHECK (rank_constant BETWEEN 1 AND 1000),
  max_results INTEGER NOT NULL CHECK (max_results BETWEEN 1 AND 200),
  candidate_ids JSONB NOT NULL CHECK (jsonb_typeof(candidate_ids) = 'array'),
  fused_candidates JSONB NOT NULL CHECK (jsonb_typeof(fused_candidates) = 'array'),
  source_refs JSONB NOT NULL CHECK (jsonb_typeof(source_refs) = 'array'),
  fusion_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed = TRUE),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (run_id, idempotency_key)
);

CREATE TRIGGER agent_retrieval_fusion_audits_are_append_only
  BEFORE UPDATE OR DELETE ON agent_retrieval_fusion_audits
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_retrieval_fusion_audits_run_idx
  ON agent_retrieval_fusion_audits (run_id, sequence);
