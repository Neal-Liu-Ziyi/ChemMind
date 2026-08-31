CREATE TABLE agent_experiment_design_evaluation_cases (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 240),
  research_mode TEXT NOT NULL CHECK (research_mode IN ('reaction-optimization', 'reaction-discovery', 'mechanism')),
  split TEXT NOT NULL CHECK (split IN ('calibration', 'held-out')),
  definition JSONB NOT NULL CHECK (jsonb_typeof(definition) = 'object'),
  definition_hash TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher' CHECK (created_by = 'researcher'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_experiment_design_evaluation_runs (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES agent_experiment_design_evaluation_cases(id) ON DELETE RESTRICT,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  profile_hash TEXT NOT NULL,
  generator_version TEXT NOT NULL,
  verifier_version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  output JSONB NOT NULL CHECK (jsonb_typeof(output) = 'object'),
  output_hash TEXT NOT NULL,
  verification JSONB NOT NULL CHECK (jsonb_typeof(verification) = 'object'),
  request_hash TEXT NOT NULL,
  response_hash TEXT NOT NULL,
  input_tokens INTEGER CHECK (input_tokens IS NULL OR input_tokens >= 0),
  output_tokens INTEGER CHECK (output_tokens IS NULL OR output_tokens >= 0),
  metrics JSONB NOT NULL CHECK (jsonb_typeof(metrics) = 'object'),
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher' CHECK (created_by = 'researcher'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, profile_version) REFERENCES agent_model_provider_profiles(profile_id, version),
  UNIQUE (case_id, profile_id, profile_version, profile_hash)
);

CREATE TABLE agent_experiment_design_evaluation_sets (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  profile_hash TEXT NOT NULL,
  evaluation_run_ids JSONB NOT NULL CHECK (jsonb_typeof(evaluation_run_ids) = 'array'),
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  metrics JSONB NOT NULL CHECK (jsonb_typeof(metrics) = 'object'),
  findings JSONB NOT NULL CHECK (jsonb_typeof(findings) = 'array'),
  set_hash TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher' CHECK (created_by = 'researcher'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, profile_version) REFERENCES agent_model_provider_profiles(profile_id, version)
);

CREATE TABLE agent_experiment_design_deployment_decisions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  profile_hash TEXT NOT NULL,
  evaluation_set_id TEXT NOT NULL REFERENCES agent_experiment_design_evaluation_sets(id) ON DELETE RESTRICT,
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

CREATE TRIGGER agent_experiment_design_evaluation_cases_are_append_only BEFORE UPDATE OR DELETE ON agent_experiment_design_evaluation_cases FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_experiment_design_evaluation_runs_are_append_only BEFORE UPDATE OR DELETE ON agent_experiment_design_evaluation_runs FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_experiment_design_evaluation_sets_are_append_only BEFORE UPDATE OR DELETE ON agent_experiment_design_evaluation_sets FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_experiment_design_deployment_decisions_are_append_only BEFORE UPDATE OR DELETE ON agent_experiment_design_deployment_decisions FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_experiment_design_runs_profile_idx ON agent_experiment_design_evaluation_runs(profile_id, profile_version, sequence);
CREATE INDEX agent_experiment_design_decisions_profile_idx ON agent_experiment_design_deployment_decisions(profile_id, profile_version, sequence);
