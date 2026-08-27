CREATE TABLE retrieval_evaluation_cases (
  case_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  source_run_id TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'superseded')),
  definition JSONB NOT NULL CHECK (jsonb_typeof(definition) = 'object'),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  idempotency_key TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'researcher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (case_id, version),
  UNIQUE (project_id, idempotency_key),
  FOREIGN KEY (project_id, source_run_id)
    REFERENCES agent_runs(project_id, id) ON DELETE CASCADE
);

CREATE TABLE retrieval_evaluation_runs (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  case_id TEXT NOT NULL,
  case_version INTEGER NOT NULL,
  source_run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  evaluator_version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('passed', 'limited', 'failed')),
  deterministic_metrics JSONB NOT NULL CHECK (jsonb_typeof(deterministic_metrics) = 'object'),
  model_metrics JSONB NOT NULL CHECK (jsonb_typeof(model_metrics) = 'object'),
  comparison JSONB NOT NULL CHECK (jsonb_typeof(comparison) = 'object'),
  gates JSONB NOT NULL CHECK (jsonb_typeof(gates) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (case_id, case_version)
    REFERENCES retrieval_evaluation_cases(case_id, version),
  FOREIGN KEY (project_id, source_run_id)
    REFERENCES agent_runs(project_id, id) ON DELETE CASCADE
);

CREATE TRIGGER retrieval_evaluation_cases_are_append_only
  BEFORE UPDATE OR DELETE ON retrieval_evaluation_cases
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER retrieval_evaluation_runs_are_append_only
  BEFORE UPDATE OR DELETE ON retrieval_evaluation_runs
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX retrieval_evaluation_cases_project_time_idx
  ON retrieval_evaluation_cases (project_id, created_at DESC);

CREATE INDEX retrieval_evaluation_runs_project_sequence_idx
  ON retrieval_evaluation_runs (project_id, sequence DESC);
