CREATE TABLE agent_embedding_evaluation_cases (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  source_run_id TEXT NOT NULL,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  agent_id TEXT NOT NULL,
  role_id TEXT NOT NULL,
  information_cutoff TIMESTAMPTZ NOT NULL,
  name TEXT NOT NULL,
  split TEXT NOT NULL CHECK (split IN ('calibration', 'held-out')),
  query_text TEXT NOT NULL,
  query_hash TEXT NOT NULL,
  candidate_ids JSONB NOT NULL CHECK (jsonb_typeof(candidate_ids) = 'array'),
  expected_memory_ids JSONB NOT NULL CHECK (jsonb_typeof(expected_memory_ids) = 'array'),
  input_hashes JSONB NOT NULL CHECK (jsonb_typeof(input_hashes) = 'object'),
  source_refs JSONB NOT NULL CHECK (jsonb_typeof(source_refs) = 'array'),
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'retired')),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed = TRUE),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (project_id, source_run_id)
    REFERENCES agent_runs(project_id, id) ON DELETE CASCADE,
  FOREIGN KEY (profile_id, profile_version)
    REFERENCES agent_embedding_profiles(id, version),
  UNIQUE (source_run_id, profile_id, profile_version, agent_id, role_id, idempotency_key),
  CHECK (jsonb_array_length(candidate_ids) BETWEEN 1 AND 100),
  CHECK (jsonb_array_length(expected_memory_ids) BETWEEN 1 AND 100)
);

CREATE TABLE agent_embedding_evaluation_sets (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  source_run_id TEXT NOT NULL,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  case_ids JSONB NOT NULL CHECK (jsonb_typeof(case_ids) = 'array'),
  evaluation_ids JSONB NOT NULL CHECK (jsonb_typeof(evaluation_ids) = 'array'),
  threshold_policy JSONB NOT NULL CHECK (jsonb_typeof(threshold_policy) = 'object'),
  metrics JSONB NOT NULL CHECK (jsonb_typeof(metrics) = 'object'),
  gates JSONB NOT NULL CHECK (jsonb_typeof(gates) = 'object'),
  status TEXT NOT NULL CHECK (status IN ('passed', 'limited', 'failed')),
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed = TRUE),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (project_id, source_run_id)
    REFERENCES agent_runs(project_id, id) ON DELETE CASCADE,
  FOREIGN KEY (profile_id, profile_version)
    REFERENCES agent_embedding_profiles(id, version)
);

CREATE TRIGGER agent_embedding_evaluation_cases_are_append_only
  BEFORE UPDATE OR DELETE ON agent_embedding_evaluation_cases
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_embedding_evaluation_sets_are_append_only
  BEFORE UPDATE OR DELETE ON agent_embedding_evaluation_sets
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_embedding_evaluation_cases_run_profile_idx
  ON agent_embedding_evaluation_cases (source_run_id, profile_id, profile_version, split, sequence);
CREATE INDEX agent_embedding_evaluation_sets_profile_idx
  ON agent_embedding_evaluation_sets (profile_id, profile_version, sequence DESC);
