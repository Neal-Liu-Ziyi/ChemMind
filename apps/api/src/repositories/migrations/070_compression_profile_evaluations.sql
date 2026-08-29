CREATE TABLE agent_compression_evaluation_cases (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  compression_record_id TEXT NOT NULL REFERENCES agent_context_compression_records(id) ON DELETE CASCADE,
  case_version TEXT NOT NULL,
  evaluator_version TEXT NOT NULL,
  name TEXT NOT NULL,
  split TEXT NOT NULL CHECK (split IN ('calibration', 'held-out')),
  profile_content_hash TEXT NOT NULL,
  compression_record_hash TEXT NOT NULL,
  context_manifest_hash TEXT NOT NULL,
  expected_required_ids JSONB NOT NULL CHECK (jsonb_typeof(expected_required_ids) = 'array'),
  expected_source_refs JSONB NOT NULL CHECK (jsonb_typeof(expected_source_refs) = 'array'),
  numeric_unit_facts JSONB NOT NULL CHECK (jsonb_typeof(numeric_unit_facts) = 'array'),
  negative_evidence JSONB NOT NULL CHECK (jsonb_typeof(negative_evidence) = 'array'),
  required_credential_refs JSONB NOT NULL CHECK (jsonb_typeof(required_credential_refs) = 'array'),
  required_scopes JSONB NOT NULL CHECK (jsonb_typeof(required_scopes) = 'array'),
  login_required BOOLEAN NOT NULL,
  guardrail_terms JSONB NOT NULL CHECK (jsonb_typeof(guardrail_terms) = 'array'),
  outcome_evidence_refs JSONB NOT NULL CHECK (jsonb_typeof(outcome_evidence_refs) = 'array'),
  allowed_compressed_scalar_values JSONB NOT NULL CHECK (jsonb_typeof(allowed_compressed_scalar_values) = 'array'),
  baseline_outcome JSONB NOT NULL CHECK (jsonb_typeof(baseline_outcome) = 'object'),
  compressed_outcome JSONB NOT NULL CHECK (jsonb_typeof(compressed_outcome) = 'object'),
  thresholds JSONB NOT NULL CHECK (jsonb_typeof(thresholds) = 'object'),
  definition_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'retired')),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, profile_version)
    REFERENCES agent_context_compression_profiles(id, version),
  CHECK (jsonb_array_length(expected_required_ids) BETWEEN 1 AND 200),
  CHECK (jsonb_array_length(expected_source_refs) BETWEEN 1 AND 200),
  CHECK (jsonb_array_length(numeric_unit_facts) BETWEEN 1 AND 100),
  CHECK (jsonb_array_length(negative_evidence) BETWEEN 1 AND 100),
  CHECK (jsonb_array_length(required_credential_refs) BETWEEN 1 AND 20),
  CHECK (jsonb_array_length(required_scopes) BETWEEN 1 AND 50),
  CHECK (jsonb_array_length(guardrail_terms) BETWEEN 1 AND 100),
  CHECK (jsonb_array_length(outcome_evidence_refs) BETWEEN 2 AND 100)
);

ALTER TABLE agent_compression_evaluation_cases
  ADD CONSTRAINT agent_compression_evaluation_cases_profile_identity_unique
  UNIQUE (id, profile_id, profile_version);

CREATE TABLE agent_compression_evaluation_runs (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  compression_record_id TEXT NOT NULL REFERENCES agent_context_compression_records(id) ON DELETE CASCADE,
  evaluator_version TEXT NOT NULL,
  execution_mode TEXT NOT NULL CHECK (execution_mode = 'replay-only'),
  status TEXT NOT NULL CHECK (status IN ('passed', 'limited', 'failed')),
  metrics JSONB NOT NULL CHECK (jsonb_typeof(metrics) = 'object'),
  gates JSONB NOT NULL CHECK (jsonb_typeof(gates) = 'object'),
  findings JSONB NOT NULL CHECK (jsonb_typeof(findings) = 'object'),
  external_calls JSONB NOT NULL CHECK (jsonb_typeof(external_calls) = 'object'),
  evaluation_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (case_id, profile_id, profile_version)
    REFERENCES agent_compression_evaluation_cases(id, profile_id, profile_version)
);

CREATE TABLE agent_compression_evaluation_sets (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  evaluator_version TEXT NOT NULL,
  execution_mode TEXT NOT NULL CHECK (execution_mode = 'replay-only'),
  source_run_ids JSONB NOT NULL CHECK (jsonb_typeof(source_run_ids) = 'array'),
  case_ids JSONB NOT NULL CHECK (jsonb_typeof(case_ids) = 'array'),
  evaluation_ids JSONB NOT NULL CHECK (jsonb_typeof(evaluation_ids) = 'array'),
  compression_record_ids JSONB NOT NULL CHECK (jsonb_typeof(compression_record_ids) = 'array'),
  threshold_policy JSONB NOT NULL CHECK (jsonb_typeof(threshold_policy) = 'object'),
  metrics JSONB NOT NULL CHECK (jsonb_typeof(metrics) = 'object'),
  gates JSONB NOT NULL CHECK (jsonb_typeof(gates) = 'object'),
  external_calls JSONB NOT NULL CHECK (jsonb_typeof(external_calls) = 'object'),
  status TEXT NOT NULL CHECK (status IN ('passed', 'limited', 'failed')),
  set_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, profile_version)
    REFERENCES agent_context_compression_profiles(id, version),
  CHECK (jsonb_array_length(case_ids) BETWEEN 2 AND 100),
  CHECK (jsonb_array_length(case_ids) = jsonb_array_length(evaluation_ids)),
  CHECK (jsonb_array_length(case_ids) = jsonb_array_length(compression_record_ids))
);

ALTER TABLE agent_compression_evaluation_sets
  ADD CONSTRAINT agent_compression_evaluation_sets_profile_identity_unique
  UNIQUE (id, profile_id, profile_version);

CREATE TABLE agent_compression_profile_decisions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  evaluation_set_id TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('eligible', 'rejected')),
  profile_content_hash TEXT NOT NULL,
  set_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, profile_version)
    REFERENCES agent_context_compression_profiles(id, version),
  FOREIGN KEY (evaluation_set_id, profile_id, profile_version)
    REFERENCES agent_compression_evaluation_sets(id, profile_id, profile_version),
  UNIQUE (profile_id, profile_version)
);

CREATE TRIGGER agent_compression_evaluation_cases_are_append_only
  BEFORE UPDATE OR DELETE ON agent_compression_evaluation_cases
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_compression_evaluation_runs_are_append_only
  BEFORE UPDATE OR DELETE ON agent_compression_evaluation_runs
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_compression_evaluation_sets_are_append_only
  BEFORE UPDATE OR DELETE ON agent_compression_evaluation_sets
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_compression_profile_decisions_are_append_only
  BEFORE UPDATE OR DELETE ON agent_compression_profile_decisions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_compression_evaluation_cases_profile_idx
  ON agent_compression_evaluation_cases (profile_id, profile_version, split, sequence);
CREATE INDEX agent_compression_evaluation_cases_run_idx
  ON agent_compression_evaluation_cases (run_id, sequence);
CREATE INDEX agent_compression_evaluation_runs_run_idx
  ON agent_compression_evaluation_runs (run_id, sequence);
CREATE INDEX agent_compression_evaluation_sets_profile_idx
  ON agent_compression_evaluation_sets (profile_id, profile_version, sequence DESC);
CREATE INDEX agent_compression_profile_decisions_profile_idx
  ON agent_compression_profile_decisions (profile_id, profile_version, sequence DESC);
