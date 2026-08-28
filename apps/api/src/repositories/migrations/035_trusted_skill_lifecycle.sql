CREATE TABLE capability_skills (
  id TEXT PRIMARY KEY,
  server_id TEXT NOT NULL REFERENCES capability_servers(id),
  name TEXT NOT NULL,
  capability_summary TEXT NOT NULL,
  instructions TEXT NOT NULL CHECK (char_length(instructions) BETWEEN 1 AND 16000),
  required_tools JSONB NOT NULL CHECK (jsonb_typeof(required_tools) = 'array'),
  required_scopes JSONB NOT NULL CHECK (jsonb_typeof(required_scopes) = 'array'),
  privacy_classes JSONB NOT NULL CHECK (jsonb_typeof(privacy_classes) = 'array'),
  compatibility JSONB NOT NULL CHECK (jsonb_typeof(compatibility) = 'object'),
  latency_class TEXT NOT NULL CHECK (latency_class IN ('low', 'interactive', 'background')),
  side_effect_level TEXT NOT NULL CHECK (side_effect_level IN ('read-only', 'draft-only', 'researcher-confirmed', 'high-risk')),
  trust_tier TEXT NOT NULL CHECK (trust_tier IN ('internal', 'verified', 'untrusted')),
  version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'disabled', 'deprecated')),
  evaluation_version TEXT NOT NULL,
  instruction_hash TEXT NOT NULL,
  instruction_token_count INTEGER NOT NULL CHECK (instruction_token_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (server_id, name, version)
);

ALTER TABLE agent_steps
  ADD COLUMN allowed_skills JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(allowed_skills) = 'array');

CREATE TABLE agent_capability_skill_requests (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT NOT NULL REFERENCES agent_steps(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  program_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  role_id TEXT NOT NULL,
  information_cutoff TIMESTAMPTZ,
  run_state_version INTEGER NOT NULL CHECK (run_state_version > 0),
  server_domain TEXT NOT NULL,
  capability TEXT NOT NULL,
  operation TEXT NOT NULL,
  target TEXT NOT NULL,
  required_inputs JSONB NOT NULL CHECK (jsonb_typeof(required_inputs) = 'array'),
  expected_output TEXT NOT NULL,
  required_scopes JSONB NOT NULL CHECK (jsonb_typeof(required_scopes) = 'array'),
  side_effect_level TEXT NOT NULL CHECK (side_effect_level IN ('read-only', 'draft-only', 'researcher-confirmed', 'high-risk')),
  privacy_scope TEXT NOT NULL,
  latency_class TEXT NOT NULL,
  reason TEXT NOT NULL,
  max_candidates INTEGER NOT NULL CHECK (max_candidates BETWEEN 1 AND 3),
  instruction_token_budget INTEGER NOT NULL CHECK (instruction_token_budget >= 128),
  status TEXT NOT NULL CHECK (status IN ('policy-eligible', 'rejected')),
  selected_skill_ids JSONB NOT NULL CHECK (jsonb_typeof(selected_skill_ids) = 'array'),
  estimated_context_tokens INTEGER NOT NULL CHECK (estimated_context_tokens >= 0),
  reason_codes JSONB NOT NULL CHECK (jsonb_typeof(reason_codes) = 'array'),
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  request_fingerprint TEXT NOT NULL,
  discovery_round INTEGER NOT NULL CHECK (discovery_round BETWEEN 1 AND 3),
  created_by TEXT NOT NULL DEFAULT 'agent',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (run_id, idempotency_key)
);

CREATE TABLE agent_capability_skill_decisions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES agent_capability_skill_requests(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  server_id TEXT NOT NULL REFERENCES capability_servers(id),
  skill_id TEXT NOT NULL REFERENCES capability_skills(id),
  decision TEXT NOT NULL CHECK (decision IN ('policy-eligible', 'rejected')),
  rank INTEGER,
  score NUMERIC NOT NULL,
  reason_codes JSONB NOT NULL CHECK (jsonb_typeof(reason_codes) = 'array'),
  level_one_summary JSONB NOT NULL CHECK (jsonb_typeof(level_one_summary) = 'object'),
  instructions_loaded BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (request_id, skill_id)
);

CREATE TABLE agent_capability_skill_authorizations (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES agent_capability_skill_requests(id) ON DELETE CASCADE,
  decision_id TEXT NOT NULL REFERENCES agent_capability_skill_decisions(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT NOT NULL REFERENCES agent_steps(id) ON DELETE CASCADE,
  skill_id TEXT NOT NULL REFERENCES capability_skills(id),
  status TEXT NOT NULL CHECK (status IN ('authorized', 'rejected')),
  request_run_state_version INTEGER NOT NULL CHECK (request_run_state_version > 0),
  role_policy_version INTEGER NOT NULL CHECK (role_policy_version > 0),
  task_envelope_hash TEXT NOT NULL,
  reason_codes JSONB NOT NULL CHECK (jsonb_typeof(reason_codes) = 'array'),
  authorized_by TEXT NOT NULL DEFAULT 'harness',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (request_id, skill_id)
);

CREATE TABLE agent_capability_skill_loads (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  authorization_id TEXT NOT NULL UNIQUE REFERENCES agent_capability_skill_authorizations(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL REFERENCES agent_capability_skill_requests(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT NOT NULL REFERENCES agent_steps(id) ON DELETE CASCADE,
  skill_id TEXT NOT NULL REFERENCES capability_skills(id),
  load_level INTEGER NOT NULL CHECK (load_level = 2),
  status TEXT NOT NULL CHECK (status IN ('loaded', 'rejected')),
  registry_skill_version TEXT NOT NULL,
  instruction_hash TEXT,
  instruction_token_count INTEGER NOT NULL CHECK (instruction_token_count >= 0),
  instruction_token_budget INTEGER NOT NULL CHECK (instruction_token_budget >= 128),
  reason_codes JSONB NOT NULL CHECK (jsonb_typeof(reason_codes) = 'array'),
  loaded_by TEXT NOT NULL DEFAULT 'harness',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((status = 'loaded' AND instruction_hash IS NOT NULL) OR status = 'rejected')
);

CREATE TABLE agent_capability_skill_lifecycle_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES agent_capability_skill_requests(id) ON DELETE CASCADE,
  authorization_id TEXT REFERENCES agent_capability_skill_authorizations(id) ON DELETE CASCADE,
  load_id TEXT REFERENCES agent_capability_skill_loads(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT NOT NULL REFERENCES agent_steps(id) ON DELETE CASCADE,
  skill_id TEXT NOT NULL REFERENCES capability_skills(id),
  event_type TEXT NOT NULL CHECK (event_type IN ('candidate-evaluated', 'request-resolved', 'authorized', 'authorization-rejected', 'instructions-loaded', 'instructions-load-rejected', 'released')),
  actor_type TEXT NOT NULL CHECK (actor_type IN ('harness', 'agent')),
  payload JSONB NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE agent_context_manifests
  ADD COLUMN skill_authorization_ids JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(skill_authorization_ids) = 'array'),
  ADD COLUMN skill_load_ids JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(skill_load_ids) = 'array');

CREATE TRIGGER capability_skills_are_append_only
  BEFORE UPDATE OR DELETE ON capability_skills
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_capability_skill_requests_are_append_only
  BEFORE UPDATE OR DELETE ON agent_capability_skill_requests
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_capability_skill_decisions_are_append_only
  BEFORE UPDATE OR DELETE ON agent_capability_skill_decisions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_capability_skill_authorizations_are_append_only
  BEFORE UPDATE OR DELETE ON agent_capability_skill_authorizations
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_capability_skill_loads_are_append_only
  BEFORE UPDATE OR DELETE ON agent_capability_skill_loads
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_capability_skill_lifecycle_events_are_append_only
  BEFORE UPDATE OR DELETE ON agent_capability_skill_lifecycle_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE UNIQUE INDEX agent_capability_skill_release_once_idx
  ON agent_capability_skill_lifecycle_events (load_id)
  WHERE event_type = 'released';
CREATE INDEX agent_capability_skill_requests_run_sequence_idx
  ON agent_capability_skill_requests (run_id, sequence);
CREATE INDEX agent_capability_skill_decisions_request_rank_idx
  ON agent_capability_skill_decisions (request_id, rank, sequence);
CREATE INDEX agent_capability_skill_authorizations_run_sequence_idx
  ON agent_capability_skill_authorizations (run_id, sequence);
CREATE INDEX agent_capability_skill_loads_run_sequence_idx
  ON agent_capability_skill_loads (run_id, sequence);
CREATE INDEX agent_capability_skill_lifecycle_run_sequence_idx
  ON agent_capability_skill_lifecycle_events (run_id, sequence);
