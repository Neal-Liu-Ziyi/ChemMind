CREATE TABLE agent_memory_manifests (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  run_state_version INTEGER NOT NULL CHECK (run_state_version > 0),
  step_id TEXT REFERENCES agent_steps(id) ON DELETE SET NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  program_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  role_id TEXT NOT NULL,
  information_cutoff TIMESTAMPTZ NOT NULL,
  purpose TEXT NOT NULL,
  manifest_version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ready', 'awaiting-researcher')),
  candidate_ids JSONB NOT NULL CHECK (jsonb_typeof(candidate_ids) = 'array'),
  candidate_summaries JSONB NOT NULL CHECK (jsonb_typeof(candidate_summaries) = 'array'),
  selected_ids JSONB NOT NULL CHECK (jsonb_typeof(selected_ids) = 'array'),
  overflow_ids JSONB NOT NULL CHECK (jsonb_typeof(overflow_ids) = 'array'),
  excluded JSONB NOT NULL CHECK (jsonb_typeof(excluded) = 'array'),
  token_estimates JSONB NOT NULL CHECK (jsonb_typeof(token_estimates) = 'object'),
  selected_tokens INTEGER NOT NULL CHECK (selected_tokens >= 0),
  soft_token_budget INTEGER NOT NULL CHECK (soft_token_budget >= 128),
  hard_token_limit INTEGER NOT NULL CHECK (hard_token_limit >= soft_token_budget),
  max_items INTEGER NOT NULL CHECK (max_items BETWEEN 1 AND 100),
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  selection_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (run_id, idempotency_key)
);

CREATE TABLE agent_memory_manifest_decisions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  manifest_id TEXT NOT NULL REFERENCES agent_memory_manifests(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('use-bounded', 'increase-budget', 'include-selected', 'cancel')),
  status TEXT NOT NULL CHECK (status IN ('approved', 'cancelled')),
  requested_memory_ids JSONB NOT NULL CHECK (jsonb_typeof(requested_memory_ids) = 'array'),
  requested_soft_token_budget INTEGER,
  final_selected_ids JSONB NOT NULL CHECK (jsonb_typeof(final_selected_ids) = 'array'),
  final_selected_tokens INTEGER NOT NULL CHECK (final_selected_tokens >= 0),
  final_soft_token_budget INTEGER NOT NULL CHECK (final_soft_token_budget >= 128),
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed = TRUE),
  idempotency_key TEXT NOT NULL,
  decision_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (manifest_id),
  UNIQUE (manifest_id, idempotency_key)
);

ALTER TABLE agent_context_manifests
  ADD COLUMN memory_manifest_id TEXT REFERENCES agent_memory_manifests(id) ON DELETE SET NULL;

CREATE TRIGGER agent_memory_manifests_are_append_only
  BEFORE UPDATE OR DELETE ON agent_memory_manifests
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_memory_manifest_decisions_are_append_only
  BEFORE UPDATE OR DELETE ON agent_memory_manifest_decisions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_memory_manifests_run_sequence_idx
  ON agent_memory_manifests (run_id, run_state_version, sequence);
CREATE INDEX agent_memory_manifest_decisions_run_sequence_idx
  ON agent_memory_manifest_decisions (run_id, sequence);
