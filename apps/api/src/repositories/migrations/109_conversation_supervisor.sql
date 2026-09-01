ALTER TABLE agent_conversation_messages
  DROP CONSTRAINT IF EXISTS agent_conversation_messages_message_type_check;
ALTER TABLE agent_conversation_messages
  ADD CONSTRAINT agent_conversation_messages_message_type_check CHECK (message_type IN (
    'request', 'intake-summary', 'status', 'decision', 'blocker',
    'supervisor-request', 'supervisor-response', 'supervisor-blocker'
  ));

ALTER TABLE agent_research_intakes
  DROP CONSTRAINT IF EXISTS agent_research_intakes_request_privacy_check;
ALTER TABLE agent_research_intakes
  ADD CONSTRAINT agent_research_intakes_request_privacy_check CHECK (request_privacy IN (
    'private-local', 'public-safe', 'model-assisted-private'
  ));
ALTER TABLE agent_research_intakes
  DROP CONSTRAINT IF EXISTS agent_research_intakes_model_execution_used_check;
ALTER TABLE agent_research_intakes
  DROP CONSTRAINT IF EXISTS agent_research_intakes_external_network_used_check;

CREATE TABLE agent_conversation_supervisor_cases (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  case_key TEXT NOT NULL UNIQUE CHECK (case_key IN ('greeting', 'insufficient', 'out-of-scope', 'optimization', 'discovery', 'mechanism')),
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 240),
  split TEXT NOT NULL CHECK (split = 'held-out'),
  definition JSONB NOT NULL CHECK (jsonb_typeof(definition) = 'object'),
  definition_hash TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher' CHECK (created_by = 'researcher'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_conversation_supervisor_runs (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES agent_conversation_supervisor_cases(id) ON DELETE RESTRICT,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL CHECK (profile_version > 0),
  profile_hash TEXT NOT NULL,
  supervisor_version TEXT NOT NULL,
  verifier_version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  output JSONB NOT NULL CHECK (jsonb_typeof(output) = 'object'),
  output_hash TEXT NOT NULL,
  verification JSONB NOT NULL CHECK (jsonb_typeof(verification) = 'object'),
  request_hash TEXT NOT NULL,
  response_hash TEXT NOT NULL,
  input_tokens INTEGER CHECK (input_tokens IS NULL OR input_tokens >= 0),
  output_tokens INTEGER CHECK (output_tokens IS NULL OR output_tokens >= 0),
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher' CHECK (created_by = 'researcher'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, profile_version) REFERENCES agent_model_provider_profiles(profile_id, version),
  UNIQUE (case_id, profile_id, profile_version, profile_hash)
);

CREATE TABLE agent_conversation_supervisor_sets (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL CHECK (profile_version > 0),
  profile_hash TEXT NOT NULL,
  evaluation_run_ids JSONB NOT NULL CHECK (jsonb_typeof(evaluation_run_ids) = 'array'),
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  findings JSONB NOT NULL CHECK (jsonb_typeof(findings) = 'array'),
  set_hash TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher' CHECK (created_by = 'researcher'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, profile_version) REFERENCES agent_model_provider_profiles(profile_id, version)
);

CREATE TABLE agent_conversation_supervisor_deployments (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL CHECK (profile_version > 0),
  profile_hash TEXT NOT NULL,
  evaluation_set_id TEXT NOT NULL REFERENCES agent_conversation_supervisor_sets(id) ON DELETE RESTRICT,
  expected_set_hash TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('activate', 'deactivate', 'reject')),
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher' CHECK (created_by = 'researcher'),
  idempotency_key TEXT NOT NULL UNIQUE,
  decision_hash TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, profile_version) REFERENCES agent_model_provider_profiles(profile_id, version)
);

CREATE TABLE agent_conversation_supervisor_turns (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES agent_conversation_threads(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  program_id TEXT NOT NULL REFERENCES research_programs(id) ON DELETE CASCADE,
  request_message_id TEXT NOT NULL UNIQUE REFERENCES agent_conversation_messages(id) ON DELETE RESTRICT,
  response_message_id TEXT NOT NULL UNIQUE REFERENCES agent_conversation_messages(id) ON DELETE RESTRICT,
  intake_id TEXT REFERENCES agent_research_intakes(id) ON DELETE RESTRICT,
  routing_decision_id TEXT REFERENCES agent_model_provider_routing_decisions(id) ON DELETE RESTRICT,
  deployment_id TEXT NOT NULL REFERENCES agent_conversation_supervisor_deployments(id) ON DELETE RESTRICT,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL CHECK (profile_version > 0),
  profile_hash TEXT NOT NULL,
  supervisor_version TEXT NOT NULL,
  verifier_version TEXT NOT NULL,
  intent TEXT NOT NULL CHECK (intent IN ('greeting', 'insufficient-information', 'research-ready', 'out-of-scope', 'workflow-follow-up')),
  research_mode TEXT NOT NULL CHECK (research_mode IN ('reaction-optimization', 'reaction-discovery', 'mechanism', 'undetermined')),
  output JSONB NOT NULL CHECK (jsonb_typeof(output) = 'object'),
  output_hash TEXT NOT NULL,
  verification JSONB NOT NULL CHECK (jsonb_typeof(verification) = 'object'),
  verification_hash TEXT NOT NULL,
  context_hash TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response_hash TEXT NOT NULL,
  input_tokens INTEGER CHECK (input_tokens IS NULL OR input_tokens >= 0),
  output_tokens INTEGER CHECK (output_tokens IS NULL OR output_tokens >= 0),
  hidden_reasoning_included BOOLEAN NOT NULL DEFAULT FALSE CHECK (NOT hidden_reasoning_included),
  formal_record_write BOOLEAN NOT NULL DEFAULT FALSE CHECK (NOT formal_record_write),
  external_action_requested BOOLEAN NOT NULL DEFAULT FALSE CHECK (NOT external_action_requested),
  created_by TEXT NOT NULL DEFAULT 'harness' CHECK (created_by = 'harness'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, profile_version) REFERENCES agent_model_provider_profiles(profile_id, version)
);

CREATE TRIGGER agent_conversation_supervisor_cases_are_append_only BEFORE UPDATE OR DELETE ON agent_conversation_supervisor_cases FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_conversation_supervisor_runs_are_append_only BEFORE UPDATE OR DELETE ON agent_conversation_supervisor_runs FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_conversation_supervisor_sets_are_append_only BEFORE UPDATE OR DELETE ON agent_conversation_supervisor_sets FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_conversation_supervisor_deployments_are_append_only BEFORE UPDATE OR DELETE ON agent_conversation_supervisor_deployments FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_conversation_supervisor_turns_are_append_only BEFORE UPDATE OR DELETE ON agent_conversation_supervisor_turns FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_conversation_supervisor_runs_profile_idx ON agent_conversation_supervisor_runs(profile_id, profile_version, sequence);
CREATE INDEX agent_conversation_supervisor_deployments_profile_idx ON agent_conversation_supervisor_deployments(profile_id, profile_version, sequence);
CREATE INDEX agent_conversation_supervisor_turns_thread_idx ON agent_conversation_supervisor_turns(thread_id, sequence);
