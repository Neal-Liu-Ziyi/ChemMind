CREATE TABLE agent_capability_authorizations (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES agent_capability_requests(id) ON DELETE CASCADE,
  decision_id TEXT NOT NULL REFERENCES agent_capability_decisions(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT NOT NULL REFERENCES agent_steps(id) ON DELETE CASCADE,
  tool_id TEXT NOT NULL REFERENCES capability_tools(id),
  status TEXT NOT NULL CHECK (status IN ('authorized', 'rejected')),
  request_run_state_version INTEGER NOT NULL CHECK (request_run_state_version > 0),
  role_policy_version INTEGER NOT NULL CHECK (role_policy_version > 0),
  task_envelope_hash TEXT NOT NULL,
  reason_codes JSONB NOT NULL CHECK (jsonb_typeof(reason_codes) = 'array'),
  authorized_by TEXT NOT NULL DEFAULT 'harness',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (request_id, tool_id)
);

CREATE TABLE agent_capability_schema_loads (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  authorization_id TEXT NOT NULL UNIQUE REFERENCES agent_capability_authorizations(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL REFERENCES agent_capability_requests(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT NOT NULL REFERENCES agent_steps(id) ON DELETE CASCADE,
  tool_id TEXT NOT NULL REFERENCES capability_tools(id),
  load_level INTEGER NOT NULL CHECK (load_level = 2),
  status TEXT NOT NULL CHECK (status IN ('loaded', 'rejected')),
  registry_tool_version TEXT NOT NULL,
  input_schema_hash TEXT,
  output_schema_hash TEXT,
  schema_token_count INTEGER NOT NULL CHECK (schema_token_count >= 0),
  schema_token_budget INTEGER NOT NULL CHECK (schema_token_budget >= 128),
  reason_codes JSONB NOT NULL CHECK (jsonb_typeof(reason_codes) = 'array'),
  loaded_by TEXT NOT NULL DEFAULT 'harness',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (status = 'loaded' AND input_schema_hash IS NOT NULL AND output_schema_hash IS NOT NULL)
    OR status = 'rejected'
  )
);

CREATE TABLE agent_capability_lifecycle_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES agent_capability_requests(id) ON DELETE CASCADE,
  authorization_id TEXT REFERENCES agent_capability_authorizations(id) ON DELETE CASCADE,
  load_id TEXT REFERENCES agent_capability_schema_loads(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT NOT NULL REFERENCES agent_steps(id) ON DELETE CASCADE,
  tool_id TEXT NOT NULL REFERENCES capability_tools(id),
  event_type TEXT NOT NULL CHECK (event_type IN (
    'authorized', 'authorization-rejected', 'schema-loaded',
    'schema-load-rejected', 'released'
  )),
  actor_type TEXT NOT NULL CHECK (actor_type IN ('harness', 'agent')),
  payload JSONB NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE agent_context_manifests
  ADD COLUMN capability_authorization_ids JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(capability_authorization_ids) = 'array'),
  ADD COLUMN capability_load_ids JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(capability_load_ids) = 'array');

CREATE TRIGGER agent_capability_authorizations_are_append_only
  BEFORE UPDATE OR DELETE ON agent_capability_authorizations
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER agent_capability_schema_loads_are_append_only
  BEFORE UPDATE OR DELETE ON agent_capability_schema_loads
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER agent_capability_lifecycle_events_are_append_only
  BEFORE UPDATE OR DELETE ON agent_capability_lifecycle_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE UNIQUE INDEX agent_capability_release_once_idx
  ON agent_capability_lifecycle_events (load_id)
  WHERE event_type = 'released';

CREATE INDEX agent_capability_authorizations_run_sequence_idx
  ON agent_capability_authorizations (run_id, sequence);

CREATE INDEX agent_capability_schema_loads_run_sequence_idx
  ON agent_capability_schema_loads (run_id, sequence);

CREATE INDEX agent_capability_lifecycle_run_sequence_idx
  ON agent_capability_lifecycle_events (run_id, sequence);
