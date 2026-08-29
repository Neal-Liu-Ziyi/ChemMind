CREATE TABLE agent_graph_evaluation_cases (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  source_run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL,
  role_id TEXT NOT NULL,
  information_cutoff TIMESTAMPTZ NOT NULL,
  name TEXT NOT NULL,
  split TEXT NOT NULL CHECK (split IN ('calibration', 'held-out')),
  query_text TEXT NOT NULL,
  query_hash TEXT NOT NULL,
  graph_query_audit_id TEXT NOT NULL REFERENCES agent_graph_query_audits(id) ON DELETE CASCADE,
  expected_node_ids JSONB NOT NULL CHECK (jsonb_typeof(expected_node_ids) = 'array'),
  expected_source_refs JSONB NOT NULL CHECK (jsonb_typeof(expected_source_refs) = 'array'),
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'retired')),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed = TRUE),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (source_run_id, idempotency_key),
  CHECK (jsonb_array_length(expected_node_ids) BETWEEN 1 AND 200),
  CHECK (jsonb_array_length(expected_source_refs) BETWEEN 1 AND 100)
);

CREATE TABLE agent_graph_evaluation_runs (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES agent_graph_evaluation_cases(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  graph_query_audit_id TEXT NOT NULL REFERENCES agent_graph_query_audits(id) ON DELETE CASCADE,
  evaluator_version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('passed', 'limited', 'failed')),
  metrics JSONB NOT NULL CHECK (jsonb_typeof(metrics) = 'object'),
  gates JSONB NOT NULL CHECK (jsonb_typeof(gates) = 'object'),
  returned_node_ids JSONB NOT NULL CHECK (jsonb_typeof(returned_node_ids) = 'array'),
  returned_source_refs JSONB NOT NULL CHECK (jsonb_typeof(returned_source_refs) = 'array'),
  unauthorized_leak_count INTEGER NOT NULL CHECK (unauthorized_leak_count >= 0),
  evaluation_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed = TRUE),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (case_id, graph_query_audit_id, idempotency_key)
);

CREATE TRIGGER agent_graph_evaluation_cases_are_append_only
  BEFORE UPDATE OR DELETE ON agent_graph_evaluation_cases
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_graph_evaluation_runs_are_append_only
  BEFORE UPDATE OR DELETE ON agent_graph_evaluation_runs
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_graph_evaluation_cases_run_idx
  ON agent_graph_evaluation_cases (source_run_id, split, sequence);
CREATE INDEX agent_graph_evaluation_runs_case_idx
  ON agent_graph_evaluation_runs (case_id, sequence);
