ALTER TABLE capability_servers
  ADD COLUMN activation_policy TEXT NOT NULL DEFAULT 'baseline-internal'
    CHECK (activation_policy IN ('baseline-internal', 'evaluated-researcher'));

ALTER TABLE capability_tools
  ADD COLUMN activation_policy TEXT NOT NULL DEFAULT 'baseline-internal'
    CHECK (activation_policy IN ('baseline-internal', 'evaluated-researcher'));

ALTER TABLE capability_skills
  ADD COLUMN activation_policy TEXT NOT NULL DEFAULT 'baseline-internal'
    CHECK (activation_policy IN ('baseline-internal', 'evaluated-researcher'));

ALTER TABLE agent_approval_requests
  DROP CONSTRAINT agent_approval_requests_approval_type_check,
  ADD CONSTRAINT agent_approval_requests_approval_type_check
    CHECK (approval_type IN (
      'run-plan', 'scientific-record', 'experiment-proposal',
      'high-risk-action', 'worker-audit', 'online-source-selection'
    ));

CREATE TABLE capability_evaluation_cases (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  resource_type TEXT NOT NULL CHECK (resource_type IN ('tool', 'skill')),
  resource_id TEXT NOT NULL,
  resource_version TEXT NOT NULL,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 240),
  split TEXT NOT NULL CHECK (split IN ('calibration', 'held-out')),
  definition JSONB NOT NULL CHECK (jsonb_typeof(definition) = 'object'),
  definition_hash TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher' CHECK (created_by = 'researcher'),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (char_length(idempotency_key) BETWEEN 1 AND 240),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE capability_evaluation_runs (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES capability_evaluation_cases(id) ON DELETE CASCADE,
  resource_type TEXT NOT NULL CHECK (resource_type IN ('tool', 'skill')),
  resource_id TEXT NOT NULL,
  resource_version TEXT NOT NULL,
  resource_hash TEXT NOT NULL,
  evaluator_version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  metrics JSONB NOT NULL CHECK (jsonb_typeof(metrics) = 'object'),
  external_call_counts JSONB NOT NULL CHECK (jsonb_typeof(external_call_counts) = 'object'),
  result_hash TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher' CHECK (created_by = 'researcher'),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (char_length(idempotency_key) BETWEEN 1 AND 240),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (case_id, resource_hash)
);

CREATE TABLE capability_evaluation_sets (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  resource_type TEXT NOT NULL CHECK (resource_type IN ('tool', 'skill')),
  resource_id TEXT NOT NULL,
  resource_version TEXT NOT NULL,
  resource_hash TEXT NOT NULL,
  evaluation_run_ids JSONB NOT NULL CHECK (jsonb_typeof(evaluation_run_ids) = 'array'),
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  thresholds JSONB NOT NULL CHECK (jsonb_typeof(thresholds) = 'object'),
  set_hash TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher' CHECK (created_by = 'researcher'),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (char_length(idempotency_key) BETWEEN 1 AND 240),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE capability_deployment_decisions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  resource_type TEXT NOT NULL CHECK (resource_type IN ('tool', 'skill')),
  resource_id TEXT NOT NULL,
  resource_version TEXT NOT NULL,
  resource_hash TEXT NOT NULL,
  evaluation_set_id TEXT NOT NULL REFERENCES capability_evaluation_sets(id) ON DELETE RESTRICT,
  expected_set_hash TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('activate', 'deactivate', 'reject')),
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher' CHECK (created_by = 'researcher'),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (char_length(idempotency_key) BETWEEN 1 AND 240),
  decision_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE capability_fallback_decisions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  resource_type TEXT NOT NULL CHECK (resource_type IN ('tool', 'skill')),
  primary_resource_id TEXT NOT NULL,
  fallback_resource_id TEXT NOT NULL,
  primary_evaluation_set_id TEXT NOT NULL REFERENCES capability_evaluation_sets(id) ON DELETE RESTRICT,
  fallback_evaluation_set_id TEXT NOT NULL REFERENCES capability_evaluation_sets(id) ON DELETE RESTRICT,
  decision TEXT NOT NULL CHECK (decision IN ('allow', 'deny')),
  request_hash TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher' CHECK (created_by = 'researcher'),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (char_length(idempotency_key) BETWEEN 1 AND 240),
  decision_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (primary_resource_id <> fallback_resource_id)
);

CREATE TABLE agent_online_literature_searches (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT NOT NULL REFERENCES agent_steps(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  program_id TEXT NOT NULL,
  tool_id TEXT NOT NULL REFERENCES capability_tools(id),
  capability_request_id TEXT NOT NULL REFERENCES agent_capability_requests(id),
  capability_authorization_id TEXT NOT NULL REFERENCES agent_capability_authorizations(id),
  capability_load_id TEXT NOT NULL REFERENCES agent_capability_schema_loads(id),
  tool_invocation_id TEXT NOT NULL REFERENCES agent_tool_invocations(id),
  adapter_version TEXT NOT NULL,
  query_text TEXT NOT NULL CHECK (char_length(query_text) BETWEEN 2 AND 500),
  query_hash TEXT NOT NULL,
  query_privacy TEXT NOT NULL CHECK (query_privacy = 'public'),
  providers JSONB NOT NULL CHECK (jsonb_typeof(providers) = 'array'),
  information_cutoff TIMESTAMPTZ,
  max_results INTEGER NOT NULL CHECK (max_results BETWEEN 1 AND 20),
  provider_calls JSONB NOT NULL CHECK (jsonb_typeof(provider_calls) = 'array'),
  result_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('candidates-ready', 'failed')),
  metadata_only BOOLEAN NOT NULL CHECK (metadata_only),
  full_text_retrieved BOOLEAN NOT NULL CHECK (NOT full_text_retrieved),
  evidence_eligible BOOLEAN NOT NULL CHECK (NOT evidence_eligible),
  formal_record_write BOOLEAN NOT NULL CHECK (NOT formal_record_write),
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher' CHECK (created_by = 'researcher'),
  idempotency_key TEXT NOT NULL CHECK (char_length(idempotency_key) BETWEEN 1 AND 240),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (run_id, idempotency_key)
);

CREATE TABLE agent_online_literature_candidates (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  search_id TEXT NOT NULL REFERENCES agent_online_literature_searches(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  rank INTEGER NOT NULL CHECK (rank BETWEEN 1 AND 20),
  doi TEXT,
  title TEXT NOT NULL,
  authors JSONB NOT NULL CHECK (jsonb_typeof(authors) = 'array'),
  publication_date DATE,
  venue TEXT,
  work_type TEXT,
  landing_url TEXT,
  cited_by_count INTEGER CHECK (cited_by_count IS NULL OR cited_by_count >= 0),
  abstract_available BOOLEAN NOT NULL,
  providers JSONB NOT NULL CHECK (jsonb_typeof(providers) = 'array'),
  access JSONB NOT NULL CHECK (jsonb_typeof(access) = 'object'),
  candidate_hash TEXT NOT NULL,
  metadata_only BOOLEAN NOT NULL CHECK (metadata_only),
  full_text_retrieved BOOLEAN NOT NULL CHECK (NOT full_text_retrieved),
  evidence_eligible BOOLEAN NOT NULL CHECK (NOT evidence_eligible),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (search_id, rank),
  UNIQUE (search_id, candidate_hash)
);

CREATE TABLE agent_online_literature_candidate_decisions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  search_id TEXT NOT NULL REFERENCES agent_online_literature_searches(id) ON DELETE CASCADE,
  candidate_id TEXT NOT NULL REFERENCES agent_online_literature_candidates(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  decision TEXT NOT NULL CHECK (decision IN ('selected-for-acquisition', 'rejected')),
  expected_candidate_hash TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher' CHECK (created_by = 'researcher'),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (char_length(idempotency_key) BETWEEN 1 AND 240),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (candidate_id)
);

CREATE TRIGGER capability_evaluation_cases_are_append_only BEFORE UPDATE OR DELETE ON capability_evaluation_cases FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER capability_evaluation_runs_are_append_only BEFORE UPDATE OR DELETE ON capability_evaluation_runs FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER capability_evaluation_sets_are_append_only BEFORE UPDATE OR DELETE ON capability_evaluation_sets FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER capability_deployment_decisions_are_append_only BEFORE UPDATE OR DELETE ON capability_deployment_decisions FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER capability_fallback_decisions_are_append_only BEFORE UPDATE OR DELETE ON capability_fallback_decisions FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_online_literature_searches_are_append_only BEFORE UPDATE OR DELETE ON agent_online_literature_searches FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_online_literature_candidates_are_append_only BEFORE UPDATE OR DELETE ON agent_online_literature_candidates FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_online_literature_candidate_decisions_are_append_only BEFORE UPDATE OR DELETE ON agent_online_literature_candidate_decisions FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX capability_evaluation_cases_resource_idx ON capability_evaluation_cases (resource_type, resource_id, resource_version, sequence);
CREATE INDEX capability_evaluation_runs_resource_idx ON capability_evaluation_runs (resource_type, resource_id, resource_version, sequence);
CREATE INDEX capability_evaluation_sets_resource_idx ON capability_evaluation_sets (resource_type, resource_id, resource_version, sequence);
CREATE INDEX capability_deployment_decisions_resource_idx ON capability_deployment_decisions (resource_type, resource_id, resource_version, sequence DESC);
CREATE INDEX capability_fallback_decisions_run_idx ON capability_fallback_decisions (run_id, sequence);
CREATE INDEX agent_online_literature_searches_run_idx ON agent_online_literature_searches (run_id, sequence);
CREATE INDEX agent_online_literature_candidates_search_idx ON agent_online_literature_candidates (search_id, rank);
