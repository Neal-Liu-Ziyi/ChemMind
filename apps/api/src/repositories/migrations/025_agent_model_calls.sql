CREATE TABLE agent_model_calls (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT REFERENCES agent_steps(id) ON DELETE SET NULL,
  context_manifest_id TEXT REFERENCES agent_context_manifests(id) ON DELETE SET NULL,
  provider TEXT NOT NULL,
  protocol TEXT NOT NULL,
  model TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response_hash TEXT,
  status TEXT NOT NULL CHECK (status IN ('completed', 'failed', 'blocked')),
  input_tokens INTEGER,
  output_tokens INTEGER,
  tool_call_count INTEGER NOT NULL DEFAULT 0 CHECK (tool_call_count >= 0),
  error_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_model_calls_are_append_only
  BEFORE UPDATE OR DELETE ON agent_model_calls
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_model_calls_run_sequence_idx ON agent_model_calls (run_id, sequence);
