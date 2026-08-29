CREATE TABLE agent_context_process_evaluation_cases (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  case_version TEXT NOT NULL,
  evaluator_version TEXT NOT NULL,
  name TEXT NOT NULL,
  split TEXT NOT NULL CHECK (split = 'held-out'),
  baseline_context_manifest_id TEXT NOT NULL REFERENCES agent_context_manifests(id) ON DELETE CASCADE,
  evaluated_context_manifest_id TEXT NOT NULL REFERENCES agent_context_manifests(id) ON DELETE CASCADE,
  checkpoint_id TEXT NOT NULL REFERENCES agent_context_checkpoints(id) ON DELETE CASCADE,
  baseline_context_hash TEXT NOT NULL,
  evaluated_context_hash TEXT NOT NULL,
  checkpoint_hash TEXT NOT NULL,
  expected_required_ids JSONB NOT NULL CHECK (jsonb_typeof(expected_required_ids) = 'array'),
  expected_source_refs JSONB NOT NULL CHECK (jsonb_typeof(expected_source_refs) = 'array'),
  allowed_context_ids JSONB NOT NULL CHECK (jsonb_typeof(allowed_context_ids) = 'array'),
  allowed_source_refs JSONB NOT NULL CHECK (jsonb_typeof(allowed_source_refs) = 'array'),
  expected_fold_ids JSONB NOT NULL CHECK (jsonb_typeof(expected_fold_ids) = 'array'),
  thresholds JSONB NOT NULL CHECK (jsonb_typeof(thresholds) = 'object'),
  require_masking_evidence BOOLEAN NOT NULL,
  definition_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retired')),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (baseline_context_manifest_id <> evaluated_context_manifest_id),
  CHECK (jsonb_array_length(expected_required_ids) BETWEEN 1 AND 200),
  CHECK (jsonb_array_length(expected_source_refs) BETWEEN 1 AND 200),
  CHECK (jsonb_array_length(expected_fold_ids) BETWEEN 1 AND 50)
);

CREATE TABLE agent_context_process_evaluation_runs (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES agent_context_process_evaluation_cases(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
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
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_context_process_evaluation_cases_are_append_only
  BEFORE UPDATE OR DELETE ON agent_context_process_evaluation_cases
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_context_process_evaluation_runs_are_append_only
  BEFORE UPDATE OR DELETE ON agent_context_process_evaluation_runs
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_context_process_evaluation_cases_run_idx
  ON agent_context_process_evaluation_cases (run_id, split, sequence);
CREATE INDEX agent_context_process_evaluation_runs_run_idx
  ON agent_context_process_evaluation_runs (run_id, sequence);
CREATE INDEX agent_context_process_evaluation_runs_case_idx
  ON agent_context_process_evaluation_runs (case_id, sequence);
