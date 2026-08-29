CREATE TABLE agent_context_management_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT NOT NULL REFERENCES agent_steps(id) ON DELETE CASCADE,
  context_manifest_id TEXT NOT NULL REFERENCES agent_context_manifests(id) ON DELETE CASCADE,
  controller_version TEXT NOT NULL,
  action_summary JSONB NOT NULL CHECK (jsonb_typeof(action_summary) = 'object'),
  item_ids JSONB NOT NULL CHECK (jsonb_typeof(item_ids) = 'array'),
  before_tokens INTEGER NOT NULL CHECK (before_tokens >= 0),
  after_tokens INTEGER NOT NULL CHECK (after_tokens >= 0 AND after_tokens <= before_tokens),
  soft_token_limit INTEGER NOT NULL CHECK (soft_token_limit >= 0),
  hard_token_limit INTEGER NOT NULL CHECK (hard_token_limit >= soft_token_limit),
  preservation_contract_hash TEXT,
  controller_hash TEXT NOT NULL,
  compression_profile_versions JSONB NOT NULL CHECK (jsonb_typeof(compression_profile_versions) = 'array'),
  reason TEXT NOT NULL,
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (context_manifest_id)
);

CREATE TRIGGER agent_context_management_events_are_append_only
  BEFORE UPDATE OR DELETE ON agent_context_management_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_context_management_events_run_idx
  ON agent_context_management_events (run_id, sequence);
CREATE INDEX agent_context_management_events_manifest_idx
  ON agent_context_management_events (context_manifest_id);
