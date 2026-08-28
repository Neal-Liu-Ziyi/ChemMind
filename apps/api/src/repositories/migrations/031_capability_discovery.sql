CREATE TABLE agent_capability_requests (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT NOT NULL REFERENCES agent_steps(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  program_id TEXT NOT NULL REFERENCES research_programs(id),
  agent_id TEXT NOT NULL,
  role_id TEXT NOT NULL,
  information_cutoff TIMESTAMPTZ NOT NULL,
  server_domain TEXT NOT NULL,
  capability TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('read', 'search', 'extract', 'verify', 'draft')),
  target TEXT NOT NULL,
  required_inputs JSONB NOT NULL CHECK (jsonb_typeof(required_inputs) = 'array'),
  expected_output TEXT NOT NULL,
  required_scopes JSONB NOT NULL CHECK (jsonb_typeof(required_scopes) = 'array'),
  side_effect_level TEXT NOT NULL CHECK (side_effect_level IN (
    'read-only', 'draft-only', 'researcher-confirmed', 'high-risk'
  )),
  privacy_scope TEXT NOT NULL CHECK (privacy_scope IN ('project', 'program', 'public')),
  latency_class TEXT NOT NULL CHECK (latency_class IN ('interactive', 'background')),
  reason TEXT NOT NULL,
  max_candidates INTEGER NOT NULL CHECK (max_candidates >= 1 AND max_candidates <= 3),
  schema_token_budget INTEGER NOT NULL CHECK (schema_token_budget >= 128 AND schema_token_budget <= 2000),
  status TEXT NOT NULL CHECK (status IN ('policy-eligible', 'rejected')),
  selected_candidate_ids JSONB NOT NULL CHECK (jsonb_typeof(selected_candidate_ids) = 'array'),
  estimated_context_tokens INTEGER NOT NULL CHECK (estimated_context_tokens >= 0),
  reason_codes JSONB NOT NULL CHECK (jsonb_typeof(reason_codes) = 'array'),
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'agent',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (run_id, idempotency_key)
);

CREATE TABLE agent_capability_decisions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES agent_capability_requests(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  server_id TEXT NOT NULL REFERENCES capability_servers(id),
  tool_id TEXT NOT NULL REFERENCES capability_tools(id),
  decision TEXT NOT NULL CHECK (decision IN ('policy-eligible', 'rejected')),
  rank INTEGER CHECK (rank IS NULL OR rank > 0),
  score NUMERIC(10,4) NOT NULL CHECK (score >= 0),
  reason_codes JSONB NOT NULL CHECK (jsonb_typeof(reason_codes) = 'array'),
  level_one_summary JSONB NOT NULL CHECK (jsonb_typeof(level_one_summary) = 'object'),
  schema_loaded BOOLEAN NOT NULL DEFAULT FALSE CHECK (NOT schema_loaded),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (request_id, tool_id)
);

CREATE TABLE agent_capability_discovery_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES agent_capability_requests(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT NOT NULL REFERENCES agent_steps(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'requested', 'candidate-evaluated', 'request-resolved'
  )),
  actor_type TEXT NOT NULL CHECK (actor_type IN ('agent', 'harness')),
  payload JSONB NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_capability_requests_are_append_only
  BEFORE UPDATE OR DELETE ON agent_capability_requests
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER agent_capability_decisions_are_append_only
  BEFORE UPDATE OR DELETE ON agent_capability_decisions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER agent_capability_discovery_events_are_append_only
  BEFORE UPDATE OR DELETE ON agent_capability_discovery_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_capability_requests_run_sequence_idx
  ON agent_capability_requests (run_id, sequence);

CREATE INDEX agent_capability_decisions_request_rank_idx
  ON agent_capability_decisions (request_id, rank, sequence);

CREATE INDEX agent_capability_discovery_events_request_sequence_idx
  ON agent_capability_discovery_events (request_id, sequence);
