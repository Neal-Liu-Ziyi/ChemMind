CREATE TABLE agent_role_permission_policies (
  role_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  status TEXT NOT NULL CHECK (status IN ('draft', 'active', 'deprecated')),
  policy JSONB NOT NULL CHECK (jsonb_typeof(policy) = 'object'),
  content_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (role_id, version)
);

CREATE TABLE agent_network_egress_policies (
  policy_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  status TEXT NOT NULL CHECK (status IN ('draft', 'active', 'revoked')),
  base_url TEXT NOT NULL,
  path_prefix TEXT NOT NULL,
  methods JSONB NOT NULL CHECK (jsonb_typeof(methods) = 'array'),
  data_classes JSONB NOT NULL CHECK (jsonb_typeof(data_classes) = 'array'),
  trust_tier TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (policy_id, version)
);

CREATE TABLE agent_sandboxes (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL,
  role_id TEXT NOT NULL,
  provider_type TEXT NOT NULL CHECK (provider_type IN ('local-filesystem', 'process', 'container')),
  root_ref TEXT NOT NULL,
  resource_policy JSONB NOT NULL CHECK (jsonb_typeof(resource_policy) = 'object'),
  status TEXT NOT NULL CHECK (status IN ('provisioned', 'frozen', 'destroyed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  frozen_at TIMESTAMPTZ,
  destroyed_at TIMESTAMPTZ,
  UNIQUE (run_id, agent_id)
);

CREATE TABLE agent_capability_tokens (
  token_id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  role_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  tool_id TEXT NOT NULL,
  scopes JSONB NOT NULL CHECK (jsonb_typeof(scopes) = 'array'),
  side_effect_level TEXT NOT NULL CHECK (side_effect_level IN (
    'read-only', 'draft-only', 'researcher-confirmed', 'high-risk'
  )),
  resource_ids JSONB NOT NULL CHECK (jsonb_typeof(resource_ids) = 'array'),
  expires_at TIMESTAMPTZ NOT NULL,
  transferable BOOLEAN NOT NULL DEFAULT FALSE CHECK (NOT transferable),
  status TEXT NOT NULL CHECK (status IN ('active', 'expired', 'revoked')),
  revocation_reason TEXT,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);

CREATE TABLE agent_security_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  agent_id TEXT,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'high', 'critical')),
  decision TEXT NOT NULL CHECK (decision IN ('allowed', 'denied', 'revoked', 'frozen', 'destroyed')),
  reason_code TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(payload) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_role_permission_policies_are_append_only
  BEFORE UPDATE OR DELETE ON agent_role_permission_policies
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER agent_network_egress_policies_are_append_only
  BEFORE UPDATE OR DELETE ON agent_network_egress_policies
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER agent_security_events_are_append_only
  BEFORE UPDATE OR DELETE ON agent_security_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_sandboxes_run_status_idx ON agent_sandboxes (run_id, status);
CREATE INDEX agent_capability_tokens_run_status_idx ON agent_capability_tokens (run_id, status, expires_at);
CREATE INDEX agent_capability_tokens_agent_tool_idx ON agent_capability_tokens (agent_id, tool_id, status);
CREATE INDEX agent_security_events_run_sequence_idx ON agent_security_events (run_id, sequence);
