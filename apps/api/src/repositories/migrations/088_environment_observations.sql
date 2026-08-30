CREATE TABLE agent_environment_observations (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL,
  program_id TEXT NOT NULL,
  run_state_version INTEGER NOT NULL CHECK (run_state_version > 0),
  adapter_version TEXT NOT NULL,
  verifier_version TEXT NOT NULL,
  diagnostic_level TEXT NOT NULL CHECK (diagnostic_level = 'read-only'),
  kinds JSONB NOT NULL CHECK (jsonb_typeof(kinds) = 'array'),
  observation JSONB NOT NULL CHECK (jsonb_typeof(observation) = 'object'),
  observation_hash TEXT NOT NULL,
  verification JSONB NOT NULL CHECK (jsonb_typeof(verification) = 'object'),
  verification_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_by TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed = TRUE),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (project_id, run_id) REFERENCES agent_runs(project_id, id) ON DELETE CASCADE
);

CREATE TRIGGER agent_environment_observations_are_append_only
  BEFORE UPDATE OR DELETE ON agent_environment_observations
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_environment_observations_run_idx
  ON agent_environment_observations (run_id, sequence);
