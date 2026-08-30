CREATE TABLE agent_security_scope_revocations (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  scope_type TEXT NOT NULL CHECK (scope_type IN (
    'agent', 'run', 'project', 'tool', 'server', 'credential', 'provider'
  )),
  scope_key TEXT NOT NULL,
  display_ref TEXT NOT NULL,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  run_id TEXT REFERENCES agent_runs(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 4000),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status = 'active'),
  affected_run_ids JSONB NOT NULL CHECK (jsonb_typeof(affected_run_ids) = 'array'),
  revoked_token_ids JSONB NOT NULL CHECK (jsonb_typeof(revoked_token_ids) = 'array'),
  frozen_sandbox_ids JSONB NOT NULL CHECK (jsonb_typeof(frozen_sandbox_ids) = 'array'),
  released_tool_load_ids JSONB NOT NULL CHECK (jsonb_typeof(released_tool_load_ids) = 'array'),
  released_skill_load_ids JSONB NOT NULL CHECK (jsonb_typeof(released_skill_load_ids) = 'array'),
  checkpoint_refs JSONB NOT NULL CHECK (jsonb_typeof(checkpoint_refs) = 'array'),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher' CHECK (created_by = 'researcher'),
  idempotency_key TEXT NOT NULL CHECK (char_length(idempotency_key) BETWEEN 1 AND 240),
  request_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (scope_type, scope_key, idempotency_key)
);

CREATE TRIGGER agent_security_scope_revocations_are_append_only
  BEFORE UPDATE OR DELETE ON agent_security_scope_revocations
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_security_scope_revocations_scope_idx
  ON agent_security_scope_revocations (scope_type, scope_key, sequence DESC);
CREATE INDEX agent_security_scope_revocations_run_idx
  ON agent_security_scope_revocations (run_id, sequence DESC);
CREATE INDEX agent_security_scope_revocations_project_idx
  ON agent_security_scope_revocations (project_id, sequence DESC);
