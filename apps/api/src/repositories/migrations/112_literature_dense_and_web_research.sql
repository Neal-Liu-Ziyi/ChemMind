CREATE TABLE agent_literature_embedding_profiles (
  sequence BIGSERIAL UNIQUE,
  id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  provider_type TEXT NOT NULL CHECK (provider_type = 'local-ollama'),
  model_ref TEXT NOT NULL,
  dimensions INTEGER NOT NULL CHECK (dimensions BETWEEN 2 AND 4096),
  max_input_characters INTEGER NOT NULL CHECK (max_input_characters BETWEEN 128 AND 100000),
  model_digest TEXT NOT NULL CHECK (model_digest ~ '^[a-f0-9]{64}$'),
  profile_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'evaluation' CHECK (status = 'evaluation'),
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher',
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (id, version)
);

CREATE TABLE agent_literature_page_embeddings (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES research_programs(id) ON DELETE RESTRICT,
  document_id TEXT NOT NULL,
  page_number INTEGER NOT NULL CHECK (page_number > 0),
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  source_ref TEXT NOT NULL,
  page_input_hash TEXT NOT NULL,
  text_hash TEXT NOT NULL,
  source_refs_hash TEXT NOT NULL,
  information_cutoff TIMESTAMPTZ NOT NULL,
  dimensions INTEGER NOT NULL CHECK (dimensions BETWEEN 2 AND 4096),
  embedding DOUBLE PRECISION[] NOT NULL,
  vector_hash TEXT NOT NULL,
  model_digest TEXT NOT NULL CHECK (model_digest ~ '^[a-f0-9]{64}$'),
  request_hash TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'literature-embedding-adapter',
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, profile_version) REFERENCES agent_literature_embedding_profiles(id, version) ON DELETE RESTRICT,
  UNIQUE (document_id, page_number, profile_id, profile_version, page_input_hash)
);

CREATE TABLE agent_literature_dense_cases (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  name TEXT NOT NULL,
  split TEXT NOT NULL CHECK (split = 'held-out'),
  query_text TEXT NOT NULL,
  query_hash TEXT NOT NULL,
  expected_source_refs JSONB NOT NULL CHECK (jsonb_typeof(expected_source_refs) = 'array'),
  information_cutoff TIMESTAMPTZ NOT NULL,
  max_results INTEGER NOT NULL CHECK (max_results BETWEEN 1 AND 20),
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher',
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, profile_version) REFERENCES agent_literature_embedding_profiles(id, version) ON DELETE RESTRICT
);

CREATE TABLE agent_literature_dense_runs (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES agent_literature_dense_cases(id) ON DELETE RESTRICT,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  ranked_source_refs JSONB NOT NULL CHECK (jsonb_typeof(ranked_source_refs) = 'array'),
  metrics JSONB NOT NULL CHECK (jsonb_typeof(metrics) = 'object'),
  gates JSONB NOT NULL CHECK (jsonb_typeof(gates) = 'object'),
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  query_vector DOUBLE PRECISION[] NOT NULL,
  query_vector_hash TEXT NOT NULL,
  source_snapshot_hash TEXT NOT NULL,
  model_digest TEXT NOT NULL,
  evaluation_hash TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL DEFAULT 'harness-evaluator',
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, profile_version) REFERENCES agent_literature_embedding_profiles(id, version) ON DELETE RESTRICT
);

CREATE TABLE agent_literature_dense_sets (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  case_ids JSONB NOT NULL CHECK (jsonb_typeof(case_ids) = 'array'),
  run_ids JSONB NOT NULL CHECK (jsonb_typeof(run_ids) = 'array'),
  metrics JSONB NOT NULL CHECK (jsonb_typeof(metrics) = 'object'),
  gates JSONB NOT NULL CHECK (jsonb_typeof(gates) = 'object'),
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  set_hash TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher',
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, profile_version) REFERENCES agent_literature_embedding_profiles(id, version) ON DELETE RESTRICT
);

CREATE TABLE agent_literature_index_builds (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  evaluation_set_id TEXT NOT NULL REFERENCES agent_literature_dense_sets(id) ON DELETE RESTRICT,
  endpoint_hash TEXT NOT NULL,
  index_profile_hash TEXT NOT NULL,
  source_snapshot_hash TEXT NOT NULL,
  derivative_snapshot_hash TEXT NOT NULL,
  embedding_ids JSONB NOT NULL CHECK (jsonb_typeof(embedding_ids) = 'array'),
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  verification JSONB NOT NULL CHECK (jsonb_typeof(verification) = 'object'),
  build_hash TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher',
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, profile_version) REFERENCES agent_literature_embedding_profiles(id, version) ON DELETE RESTRICT
);

CREATE TABLE agent_literature_index_parities (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  build_id TEXT NOT NULL REFERENCES agent_literature_index_builds(id) ON DELETE RESTRICT,
  query_run_ids JSONB NOT NULL CHECK (jsonb_typeof(query_run_ids) = 'array'),
  results JSONB NOT NULL CHECK (jsonb_typeof(results) = 'array'),
  metrics JSONB NOT NULL CHECK (jsonb_typeof(metrics) = 'object'),
  gates JSONB NOT NULL CHECK (jsonb_typeof(gates) = 'object'),
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  parity_hash TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher',
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_literature_dense_deployments (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  evaluation_set_id TEXT NOT NULL REFERENCES agent_literature_dense_sets(id) ON DELETE RESTRICT,
  build_id TEXT NOT NULL REFERENCES agent_literature_index_builds(id) ON DELETE RESTRICT,
  parity_id TEXT NOT NULL REFERENCES agent_literature_index_parities(id) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK (action IN ('activate', 'deactivate', 'reject')),
  expected_profile_hash TEXT NOT NULL,
  expected_set_hash TEXT NOT NULL,
  expected_build_hash TEXT NOT NULL,
  expected_parity_hash TEXT NOT NULL,
  decision_hash TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher',
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, profile_version) REFERENCES agent_literature_embedding_profiles(id, version) ON DELETE RESTRICT
);

CREATE TABLE agent_web_research_profiles (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  adapter_version TEXT NOT NULL,
  provider_kind TEXT NOT NULL CHECK (provider_kind IN ('searxng-local', 'fixture')),
  endpoint_hash TEXT NOT NULL,
  configuration_hash TEXT NOT NULL,
  profile_hash TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher',
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_web_research_cases (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES agent_web_research_profiles(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  split TEXT NOT NULL CHECK (split = 'held-out'),
  query_text TEXT NOT NULL,
  query_hash TEXT NOT NULL,
  required_domains JSONB NOT NULL CHECK (jsonb_typeof(required_domains) = 'array'),
  required_terms JSONB NOT NULL CHECK (jsonb_typeof(required_terms) = 'array'),
  forbidden_domains JSONB NOT NULL CHECK (jsonb_typeof(forbidden_domains) = 'array'),
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher',
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_web_research_runs (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES agent_web_research_cases(id) ON DELETE RESTRICT,
  profile_id TEXT NOT NULL REFERENCES agent_web_research_profiles(id) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  result_summary JSONB NOT NULL CHECK (jsonb_typeof(result_summary) = 'object'),
  metrics JSONB NOT NULL CHECK (jsonb_typeof(metrics) = 'object'),
  gates JSONB NOT NULL CHECK (jsonb_typeof(gates) = 'object'),
  result_hash TEXT NOT NULL,
  evaluation_hash TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL DEFAULT 'harness-evaluator',
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_web_research_sets (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES agent_web_research_profiles(id) ON DELETE RESTRICT,
  case_ids JSONB NOT NULL CHECK (jsonb_typeof(case_ids) = 'array'),
  run_ids JSONB NOT NULL CHECK (jsonb_typeof(run_ids) = 'array'),
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  gates JSONB NOT NULL CHECK (jsonb_typeof(gates) = 'object'),
  set_hash TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher',
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_web_research_deployments (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES agent_web_research_profiles(id) ON DELETE RESTRICT,
  evaluation_set_id TEXT NOT NULL REFERENCES agent_web_research_sets(id) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK (action IN ('activate', 'deactivate', 'reject')),
  expected_profile_hash TEXT NOT NULL,
  expected_set_hash TEXT NOT NULL,
  decision_hash TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher',
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_web_research_searches (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE RESTRICT,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
  profile_id TEXT NOT NULL REFERENCES agent_web_research_profiles(id) ON DELETE RESTRICT,
  deployment_id TEXT NOT NULL REFERENCES agent_web_research_deployments(id) ON DELETE RESTRICT,
  query_hash TEXT NOT NULL,
  result_count INTEGER NOT NULL CHECK (result_count BETWEEN 0 AND 20),
  result_hash TEXT NOT NULL,
  provider_audit JSONB NOT NULL CHECK (jsonb_typeof(provider_audit) = 'object'),
  metadata_only BOOLEAN NOT NULL DEFAULT TRUE CHECK (metadata_only),
  formal_record_write BOOLEAN NOT NULL DEFAULT FALSE CHECK (NOT formal_record_write),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_web_research_candidates (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  search_id TEXT NOT NULL REFERENCES agent_web_research_searches(id) ON DELETE RESTRICT,
  rank INTEGER NOT NULL CHECK (rank BETWEEN 1 AND 20),
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  domain TEXT NOT NULL,
  snippet TEXT NOT NULL DEFAULT '',
  published_date TEXT,
  prompt_injection_detected BOOLEAN NOT NULL DEFAULT FALSE,
  candidate_hash TEXT NOT NULL,
  metadata_only BOOLEAN NOT NULL DEFAULT TRUE CHECK (metadata_only),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (search_id, rank), UNIQUE (search_id, candidate_hash)
);

CREATE INDEX agent_literature_page_embeddings_profile_idx ON agent_literature_page_embeddings(profile_id, profile_version, program_id, document_id, page_number);
CREATE INDEX agent_literature_dense_cases_project_idx ON agent_literature_dense_cases(project_id, sequence);
CREATE INDEX agent_literature_dense_deployments_project_idx ON agent_literature_dense_deployments(project_id, sequence DESC);

CREATE TRIGGER agent_literature_embedding_profiles_are_append_only BEFORE UPDATE OR DELETE ON agent_literature_embedding_profiles FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_literature_page_embeddings_are_append_only BEFORE UPDATE OR DELETE ON agent_literature_page_embeddings FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_literature_dense_cases_are_append_only BEFORE UPDATE OR DELETE ON agent_literature_dense_cases FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_literature_dense_runs_are_append_only BEFORE UPDATE OR DELETE ON agent_literature_dense_runs FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_literature_dense_sets_are_append_only BEFORE UPDATE OR DELETE ON agent_literature_dense_sets FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_literature_index_builds_are_append_only BEFORE UPDATE OR DELETE ON agent_literature_index_builds FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_literature_index_parities_are_append_only BEFORE UPDATE OR DELETE ON agent_literature_index_parities FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_literature_dense_deployments_are_append_only BEFORE UPDATE OR DELETE ON agent_literature_dense_deployments FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_web_research_profiles_are_append_only BEFORE UPDATE OR DELETE ON agent_web_research_profiles FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_web_research_cases_are_append_only BEFORE UPDATE OR DELETE ON agent_web_research_cases FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_web_research_runs_are_append_only BEFORE UPDATE OR DELETE ON agent_web_research_runs FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_web_research_sets_are_append_only BEFORE UPDATE OR DELETE ON agent_web_research_sets FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_web_research_deployments_are_append_only BEFORE UPDATE OR DELETE ON agent_web_research_deployments FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_web_research_searches_are_append_only BEFORE UPDATE OR DELETE ON agent_web_research_searches FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_web_research_candidates_are_append_only BEFORE UPDATE OR DELETE ON agent_web_research_candidates FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
