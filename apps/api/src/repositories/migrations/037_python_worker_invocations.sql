ALTER TABLE agent_steps
  ADD COLUMN allowed_worker_capabilities JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(allowed_worker_capabilities) = 'array');

ALTER TABLE agent_sandboxes
  DROP CONSTRAINT agent_sandboxes_provider_type_check,
  ADD CONSTRAINT agent_sandboxes_provider_type_check
    CHECK (provider_type IN ('local-filesystem', 'process', 'process-python', 'container'));

CREATE TABLE agent_worker_invocations (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT NOT NULL REFERENCES agent_steps(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL,
  role_id TEXT NOT NULL,
  worker_type TEXT NOT NULL,
  worker_version TEXT,
  protocol_version TEXT NOT NULL,
  operation TEXT NOT NULL,
  output_schema TEXT NOT NULL,
  side_effect_level TEXT NOT NULL CHECK (side_effect_level IN ('read-only', 'draft-only')),
  idempotency_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('completed', 'limited', 'failed', 'cancelled', 'timed-out', 'denied')),
  request_hash TEXT NOT NULL,
  response_hash TEXT,
  isolation_type TEXT NOT NULL,
  duration_ms INTEGER CHECK (duration_ms IS NULL OR duration_ms >= 0),
  artifact_count INTEGER NOT NULL DEFAULT 0 CHECK (artifact_count >= 0),
  observation_count INTEGER NOT NULL DEFAULT 0 CHECK (observation_count >= 0),
  uncertainty_count INTEGER NOT NULL DEFAULT 0 CHECK (uncertainty_count >= 0),
  error_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (run_id, worker_type, operation, idempotency_key)
);

CREATE TRIGGER agent_worker_invocations_are_append_only
  BEFORE UPDATE OR DELETE ON agent_worker_invocations
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_worker_invocations_run_sequence_idx
  ON agent_worker_invocations (run_id, sequence);
CREATE INDEX agent_worker_invocations_step_sequence_idx
  ON agent_worker_invocations (step_id, sequence);
