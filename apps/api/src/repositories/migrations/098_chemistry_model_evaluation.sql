CREATE TABLE agent_chemistry_model_predictions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  profile_hash TEXT NOT NULL,
  adapter_version TEXT NOT NULL,
  model_ref TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation = 'forward-reaction-prediction'),
  reactants JSONB NOT NULL CHECK (jsonb_typeof(reactants) = 'array'),
  reagents JSONB NOT NULL CHECK (jsonb_typeof(reagents) = 'array'),
  input_hash TEXT NOT NULL,
  predictions JSONB NOT NULL CHECK (jsonb_typeof(predictions) = 'array'),
  output_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('verified-draft', 'invalid-draft')),
  authority TEXT NOT NULL CHECK (authority = 'draft-only'),
  formal_record_write BOOLEAN NOT NULL CHECK (NOT formal_record_write),
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, profile_version)
    REFERENCES agent_model_provider_profiles(profile_id, version)
);

CREATE TABLE agent_chemistry_model_evaluation_cases (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  profile_hash TEXT NOT NULL,
  split TEXT NOT NULL CHECK (split IN ('calibration', 'held-out')),
  reactants JSONB NOT NULL CHECK (jsonb_typeof(reactants) = 'array'),
  reagents JSONB NOT NULL CHECK (jsonb_typeof(reagents) = 'array'),
  expected_product_smiles JSONB NOT NULL CHECK (jsonb_typeof(expected_product_smiles) = 'array'),
  input_hash TEXT NOT NULL,
  case_hash TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, profile_version)
    REFERENCES agent_model_provider_profiles(profile_id, version)
);

CREATE TABLE agent_chemistry_model_evaluation_runs (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES agent_chemistry_model_evaluation_cases(id) ON DELETE CASCADE,
  prediction_id TEXT NOT NULL REFERENCES agent_chemistry_model_predictions(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  profile_hash TEXT NOT NULL,
  split TEXT NOT NULL,
  top1_correct BOOLEAN NOT NULL,
  topk_correct BOOLEAN NOT NULL,
  invalid_prediction_count INTEGER NOT NULL CHECK (invalid_prediction_count >= 0),
  metrics JSONB NOT NULL CHECK (jsonb_typeof(metrics) = 'object'),
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  run_hash TEXT NOT NULL UNIQUE,
  external_calls JSONB NOT NULL CHECK (jsonb_typeof(external_calls) = 'object'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_chemistry_model_evaluation_sets (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  profile_hash TEXT NOT NULL,
  evaluation_run_ids JSONB NOT NULL CHECK (jsonb_typeof(evaluation_run_ids) = 'array'),
  held_out_case_count INTEGER NOT NULL CHECK (held_out_case_count >= 2),
  top1_accuracy DOUBLE PRECISION NOT NULL CHECK (top1_accuracy BETWEEN 0 AND 1),
  topk_accuracy DOUBLE PRECISION NOT NULL CHECK (topk_accuracy BETWEEN 0 AND 1),
  invalid_prediction_count INTEGER NOT NULL CHECK (invalid_prediction_count >= 0),
  thresholds JSONB NOT NULL CHECK (jsonb_typeof(thresholds) = 'object'),
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  set_hash TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, profile_version)
    REFERENCES agent_model_provider_profiles(profile_id, version)
);

CREATE TRIGGER agent_chemistry_model_predictions_are_append_only
BEFORE UPDATE OR DELETE ON agent_chemistry_model_predictions
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_chemistry_model_evaluation_cases_are_append_only
BEFORE UPDATE OR DELETE ON agent_chemistry_model_evaluation_cases
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_chemistry_model_evaluation_runs_are_append_only
BEFORE UPDATE OR DELETE ON agent_chemistry_model_evaluation_runs
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_chemistry_model_evaluation_sets_are_append_only
BEFORE UPDATE OR DELETE ON agent_chemistry_model_evaluation_sets
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_chemistry_model_predictions_run_idx
ON agent_chemistry_model_predictions (run_id, sequence);
CREATE INDEX agent_chemistry_model_cases_profile_idx
ON agent_chemistry_model_evaluation_cases (profile_id, profile_version, sequence);
CREATE INDEX agent_chemistry_model_runs_profile_idx
ON agent_chemistry_model_evaluation_runs (profile_id, profile_version, sequence);
CREATE INDEX agent_chemistry_model_sets_profile_idx
ON agent_chemistry_model_evaluation_sets (profile_id, profile_version, sequence);
