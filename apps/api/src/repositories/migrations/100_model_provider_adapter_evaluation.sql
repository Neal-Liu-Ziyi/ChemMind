CREATE TABLE agent_model_provider_adapter_evaluations (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  profile_hash TEXT NOT NULL,
  protocol TEXT NOT NULL,
  model_ref TEXT NOT NULL,
  endpoint_hash TEXT NOT NULL,
  evaluator_version TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response_hash TEXT NOT NULL,
  input_tokens INTEGER CHECK (input_tokens IS NULL OR input_tokens >= 0),
  output_tokens INTEGER CHECK (output_tokens IS NULL OR output_tokens >= 0),
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  evaluation_hash TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, profile_version)
    REFERENCES agent_model_provider_profiles(profile_id, version)
);

CREATE TRIGGER agent_model_provider_adapter_evaluations_are_append_only
BEFORE UPDATE OR DELETE ON agent_model_provider_adapter_evaluations
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_model_provider_adapter_evaluations_profile_idx
ON agent_model_provider_adapter_evaluations (profile_id, profile_version, sequence);
