ALTER TABLE agent_context_manifests
  ADD COLUMN folded_context_ids JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(folded_context_ids) = 'array');

CREATE TABLE agent_context_branches (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  parent_step_id TEXT NOT NULL REFERENCES agent_steps(id) ON DELETE CASCADE,
  parent_context_manifest_id TEXT NOT NULL REFERENCES agent_context_manifests(id) ON DELETE CASCADE,
  branch_item_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  role_id TEXT NOT NULL,
  objective TEXT NOT NULL,
  task JSONB NOT NULL CHECK (jsonb_typeof(task) = 'object'),
  task_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('planned', 'running', 'returned', 'failed', 'cancelled', 'folded')),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (parent_context_manifest_id, branch_item_id)
);

CREATE TABLE agent_context_branch_returns (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL UNIQUE REFERENCES agent_context_branches(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('completed', 'limited', 'failed')),
  return_artifact JSONB NOT NULL CHECK (jsonb_typeof(return_artifact) = 'object'),
  return_hash TEXT NOT NULL,
  verified BOOLEAN NOT NULL,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_context_folds (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL UNIQUE REFERENCES agent_context_branches(id) ON DELETE CASCADE,
  branch_return_id TEXT NOT NULL UNIQUE REFERENCES agent_context_branch_returns(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  parent_context_manifest_id TEXT NOT NULL REFERENCES agent_context_manifests(id) ON DELETE CASCADE,
  fold_version TEXT NOT NULL,
  snapshot JSONB NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  fold_hash TEXT NOT NULL,
  preservation_contract_hash TEXT,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_context_branch_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL REFERENCES agent_context_branches(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('planned', 'started', 'returned', 'failed', 'cancelled', 'folded')),
  from_status TEXT,
  to_status TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object'),
  actor_type TEXT NOT NULL CHECK (actor_type IN ('harness', 'worker', 'researcher')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_context_branch_returns_are_append_only
  BEFORE UPDATE OR DELETE ON agent_context_branch_returns
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_context_folds_are_append_only
  BEFORE UPDATE OR DELETE ON agent_context_folds
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_context_branch_events_are_append_only
  BEFORE UPDATE OR DELETE ON agent_context_branch_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_context_branches_run_idx ON agent_context_branches (run_id, sequence);
CREATE INDEX agent_context_branch_events_run_idx ON agent_context_branch_events (run_id, sequence);
CREATE INDEX agent_context_folds_run_idx ON agent_context_folds (run_id, sequence);
