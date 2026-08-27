CREATE TABLE capability_servers (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  trust_tier TEXT NOT NULL,
  permission_domain TEXT NOT NULL,
  description TEXT NOT NULL,
  data_residency TEXT NOT NULL,
  auth_profile_type TEXT NOT NULL,
  health TEXT NOT NULL CHECK (health IN ('healthy', 'degraded', 'unavailable')),
  version TEXT NOT NULL,
  source TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'disabled', 'deprecated')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE capability_tools (
  id TEXT PRIMARY KEY,
  server_id TEXT NOT NULL REFERENCES capability_servers(id),
  name TEXT NOT NULL,
  capability_summary TEXT NOT NULL,
  input_schema JSONB NOT NULL CHECK (jsonb_typeof(input_schema) = 'object'),
  output_schema JSONB NOT NULL CHECK (jsonb_typeof(output_schema) = 'object'),
  side_effect_level TEXT NOT NULL CHECK (side_effect_level IN (
    'read-only', 'draft-only', 'researcher-confirmed', 'high-risk'
  )),
  required_scopes JSONB NOT NULL CHECK (jsonb_typeof(required_scopes) = 'array'),
  privacy_classes JSONB NOT NULL CHECK (jsonb_typeof(privacy_classes) = 'array'),
  idempotency_strategy TEXT NOT NULL,
  retry_policy JSONB NOT NULL CHECK (jsonb_typeof(retry_policy) = 'object'),
  cost_class TEXT NOT NULL,
  latency_class TEXT NOT NULL,
  compatibility JSONB NOT NULL CHECK (jsonb_typeof(compatibility) = 'object'),
  trust_tier TEXT NOT NULL,
  version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'disabled', 'deprecated')),
  credential_ref TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (server_id, name, version),
  CHECK (credential_ref IS NULL OR credential_ref ~ '^vault://[A-Za-z0-9][A-Za-z0-9._-]{0,80}/[A-Za-z0-9][A-Za-z0-9._-]{0,120}$')
);

CREATE TABLE agent_tool_invocations (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT REFERENCES agent_steps(id) ON DELETE SET NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL,
  role_id TEXT NOT NULL,
  tool_id TEXT NOT NULL REFERENCES capability_tools(id),
  token_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('started', 'completed', 'denied', 'failed', 'replayed')),
  input_hash TEXT NOT NULL,
  output_hash TEXT,
  output JSONB CHECK (output IS NULL OR jsonb_typeof(output) = 'object'),
  policy_decision TEXT NOT NULL CHECK (policy_decision IN ('allowed', 'denied')),
  reason_code TEXT NOT NULL,
  duration_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER capability_servers_are_append_only
  BEFORE UPDATE OR DELETE ON capability_servers
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER capability_tools_are_append_only
  BEFORE UPDATE OR DELETE ON capability_tools
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER agent_tool_invocations_are_append_only
  BEFORE UPDATE OR DELETE ON agent_tool_invocations
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX capability_tools_server_status_idx ON capability_tools (server_id, status, name);
CREATE INDEX agent_tool_invocations_run_sequence_idx ON agent_tool_invocations (run_id, sequence);
CREATE INDEX agent_tool_invocations_idempotency_idx ON agent_tool_invocations (run_id, tool_id, idempotency_key, sequence DESC);
