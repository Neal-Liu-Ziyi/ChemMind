CREATE TABLE agent_run_episode_factors (
  run_id TEXT PRIMARY KEY REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  program_id TEXT NOT NULL REFERENCES research_programs(id) ON DELETE CASCADE,
  factor_version TEXT NOT NULL,
  harness_level TEXT NOT NULL CHECK (harness_level IN ('H0', 'H1', 'H2', 'H3', 'H4')),
  harness_profile JSONB NOT NULL CHECK (jsonb_typeof(harness_profile) = 'object'),
  harness_profile_hash TEXT NOT NULL,
  task_manifest JSONB NOT NULL CHECK (jsonb_typeof(task_manifest) = 'object'),
  task_manifest_hash TEXT NOT NULL,
  initial_data_manifest JSONB NOT NULL CHECK (jsonb_typeof(initial_data_manifest) = 'object'),
  initial_data_manifest_hash TEXT NOT NULL,
  record_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_episode_evaluation_cases (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  program_id TEXT NOT NULL REFERENCES research_programs(id) ON DELETE CASCADE,
  case_version TEXT NOT NULL,
  evaluator_version TEXT NOT NULL,
  name TEXT NOT NULL,
  episode_package_ids JSONB NOT NULL CHECK (jsonb_typeof(episode_package_ids) = 'array'),
  run_ids JSONB NOT NULL CHECK (jsonb_typeof(run_ids) = 'array'),
  harness_episode_map JSONB NOT NULL CHECK (jsonb_typeof(harness_episode_map) = 'object'),
  task_hash TEXT NOT NULL,
  model_hash TEXT NOT NULL,
  initial_data_hash TEXT NOT NULL,
  environment_hash TEXT NOT NULL,
  evaluator_hash TEXT NOT NULL,
  definition_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'retired')),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (jsonb_array_length(episode_package_ids) = 5),
  CHECK (jsonb_array_length(run_ids) = 5)
);

CREATE TABLE agent_episode_evaluation_runs (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES agent_episode_evaluation_cases(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  evaluator_version TEXT NOT NULL,
  execution_mode TEXT NOT NULL CHECK (execution_mode = 'replay-only'),
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  fixed_factors JSONB NOT NULL CHECK (jsonb_typeof(fixed_factors) = 'object'),
  episode_package_ids JSONB NOT NULL CHECK (jsonb_typeof(episode_package_ids) = 'array'),
  run_ids JSONB NOT NULL CHECK (jsonb_typeof(run_ids) = 'array'),
  level_results JSONB NOT NULL CHECK (jsonb_typeof(level_results) = 'object'),
  comparisons JSONB NOT NULL CHECK (jsonb_typeof(comparisons) = 'object'),
  gates JSONB NOT NULL CHECK (jsonb_typeof(gates) = 'object'),
  external_calls JSONB NOT NULL CHECK (jsonb_typeof(external_calls) = 'object'),
  evaluation_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_episode_evaluation_sets (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  evaluator_version TEXT NOT NULL,
  execution_mode TEXT NOT NULL CHECK (execution_mode = 'replay-only'),
  case_ids JSONB NOT NULL CHECK (jsonb_typeof(case_ids) = 'array'),
  evaluation_ids JSONB NOT NULL CHECK (jsonb_typeof(evaluation_ids) = 'array'),
  evaluation_hashes JSONB NOT NULL CHECK (jsonb_typeof(evaluation_hashes) = 'array'),
  min_cases INTEGER NOT NULL CHECK (min_cases >= 2),
  mean_comparisons JSONB NOT NULL CHECK (jsonb_typeof(mean_comparisons) = 'object'),
  gates JSONB NOT NULL CHECK (jsonb_typeof(gates) = 'object'),
  external_calls JSONB NOT NULL CHECK (jsonb_typeof(external_calls) = 'object'),
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  set_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (jsonb_array_length(case_ids) >= min_cases),
  CHECK (jsonb_array_length(case_ids) = jsonb_array_length(evaluation_ids)),
  CHECK (jsonb_array_length(case_ids) = jsonb_array_length(evaluation_hashes))
);

CREATE TRIGGER agent_episode_evaluation_cases_are_append_only
  BEFORE UPDATE OR DELETE ON agent_episode_evaluation_cases
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_run_episode_factors_are_append_only
  BEFORE UPDATE OR DELETE ON agent_run_episode_factors
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_episode_evaluation_runs_are_append_only
  BEFORE UPDATE OR DELETE ON agent_episode_evaluation_runs
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_episode_evaluation_sets_are_append_only
  BEFORE UPDATE OR DELETE ON agent_episode_evaluation_sets
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_episode_evaluation_cases_project_idx ON agent_episode_evaluation_cases (project_id, sequence);
CREATE INDEX agent_run_episode_factors_project_idx ON agent_run_episode_factors (project_id, created_at);
CREATE INDEX agent_episode_evaluation_runs_project_idx ON agent_episode_evaluation_runs (project_id, sequence);
CREATE INDEX agent_episode_evaluation_sets_project_idx ON agent_episode_evaluation_sets (project_id, sequence);
