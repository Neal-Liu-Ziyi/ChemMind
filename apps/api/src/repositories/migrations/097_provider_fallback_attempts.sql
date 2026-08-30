CREATE TABLE agent_model_provider_attempt_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  routing_decision_id TEXT NOT NULL REFERENCES agent_model_provider_routing_decisions(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT REFERENCES agent_steps(id) ON DELETE SET NULL,
  context_manifest_id TEXT REFERENCES agent_context_manifests(id) ON DELETE SET NULL,
  attempt_number INTEGER NOT NULL CHECK (attempt_number BETWEEN 1 AND 10),
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL CHECK (profile_version >= 1),
  profile_hash TEXT NOT NULL,
  fallback BOOLEAN NOT NULL,
  previous_profile_id TEXT,
  trigger_error_code TEXT,
  event_type TEXT NOT NULL CHECK (event_type IN ('started', 'succeeded', 'failed', 'blocked')),
  error_code TEXT,
  request_hash TEXT,
  response_hash TEXT,
  input_tokens INTEGER CHECK (input_tokens IS NULL OR input_tokens >= 0),
  output_tokens INTEGER CHECK (output_tokens IS NULL OR output_tokens >= 0),
  event_hash TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL DEFAULT 'harness',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (routing_decision_id, attempt_number, event_type)
);

CREATE TRIGGER agent_model_provider_attempt_events_are_append_only
BEFORE UPDATE OR DELETE ON agent_model_provider_attempt_events
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_model_provider_attempt_events_run_idx
ON agent_model_provider_attempt_events (run_id, sequence);

CREATE INDEX agent_model_provider_attempt_events_route_idx
ON agent_model_provider_attempt_events (routing_decision_id, attempt_number, sequence);
