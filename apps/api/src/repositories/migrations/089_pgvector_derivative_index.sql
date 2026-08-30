CREATE TABLE agent_vector_index_profiles (
  id TEXT PRIMARY KEY,
  embedding_profile_id TEXT NOT NULL,
  embedding_profile_version INTEGER NOT NULL,
  adapter_version TEXT NOT NULL,
  schema_version TEXT NOT NULL,
  backend TEXT NOT NULL CHECK (backend = 'pgvector'),
  index_mode TEXT NOT NULL CHECK (index_mode = 'exact'),
  dimensions INTEGER NOT NULL CHECK (dimensions BETWEEN 2 AND 4096),
  distance_metric TEXT NOT NULL CHECK (distance_metric = 'cosine'),
  normalization TEXT NOT NULL CHECK (normalization = 'l2'),
  endpoint_hash TEXT NOT NULL,
  extension_version TEXT NOT NULL,
  profile JSONB NOT NULL CHECK (jsonb_typeof(profile) = 'object'),
  profile_hash TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed = TRUE),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (embedding_profile_id, embedding_profile_version)
    REFERENCES agent_embedding_profiles(id, version)
);

CREATE TABLE agent_vector_index_builds (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES agent_vector_index_profiles(id),
  source_snapshot_hash TEXT NOT NULL,
  derivative_snapshot_hash TEXT NOT NULL,
  source_embedding_ids JSONB NOT NULL CHECK (jsonb_typeof(source_embedding_ids) = 'array'),
  indexed_embedding_ids JSONB NOT NULL CHECK (jsonb_typeof(indexed_embedding_ids) = 'array'),
  invalidated_embedding_ids JSONB NOT NULL CHECK (jsonb_typeof(invalidated_embedding_ids) = 'array'),
  source_record_count INTEGER NOT NULL CHECK (source_record_count >= 0),
  indexed_record_count INTEGER NOT NULL CHECK (indexed_record_count >= 0),
  invalidated_record_count INTEGER NOT NULL CHECK (invalidated_record_count >= 0),
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  verification JSONB NOT NULL CHECK (jsonb_typeof(verification) = 'object'),
  verification_hash TEXT NOT NULL,
  build_hash TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed = TRUE),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_vector_index_parity_runs (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES agent_vector_index_profiles(id),
  build_id TEXT NOT NULL REFERENCES agent_vector_index_builds(id),
  query_embedding_ids JSONB NOT NULL CHECK (jsonb_typeof(query_embedding_ids) = 'array'),
  query_vector_hashes JSONB NOT NULL CHECK (jsonb_typeof(query_vector_hashes) = 'array'),
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  metrics JSONB NOT NULL CHECK (jsonb_typeof(metrics) = 'object'),
  gates JSONB NOT NULL CHECK (jsonb_typeof(gates) = 'object'),
  results JSONB NOT NULL CHECK (jsonb_typeof(results) = 'array'),
  parity_hash TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed = TRUE),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (jsonb_array_length(query_embedding_ids) BETWEEN 1 AND 20)
);

CREATE TABLE agent_vector_index_deployment_decisions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES agent_vector_index_profiles(id),
  build_id TEXT NOT NULL REFERENCES agent_vector_index_builds(id),
  parity_run_id TEXT NOT NULL REFERENCES agent_vector_index_parity_runs(id),
  action TEXT NOT NULL CHECK (action IN ('activate', 'deactivate', 'reject')),
  expected_profile_hash TEXT NOT NULL,
  expected_build_hash TEXT NOT NULL,
  expected_parity_hash TEXT NOT NULL,
  decision_hash TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed = TRUE),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_vector_index_profiles_are_append_only
  BEFORE UPDATE OR DELETE ON agent_vector_index_profiles
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_vector_index_builds_are_append_only
  BEFORE UPDATE OR DELETE ON agent_vector_index_builds
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_vector_index_parity_runs_are_append_only
  BEFORE UPDATE OR DELETE ON agent_vector_index_parity_runs
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_vector_index_deployment_decisions_are_append_only
  BEFORE UPDATE OR DELETE ON agent_vector_index_deployment_decisions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_vector_index_profiles_embedding_idx
  ON agent_vector_index_profiles (embedding_profile_id, embedding_profile_version, created_at DESC);
CREATE INDEX agent_vector_index_builds_profile_idx
  ON agent_vector_index_builds (profile_id, sequence DESC);
CREATE INDEX agent_vector_index_parity_profile_idx
  ON agent_vector_index_parity_runs (profile_id, sequence DESC);
CREATE INDEX agent_vector_index_decisions_profile_idx
  ON agent_vector_index_deployment_decisions (profile_id, sequence DESC);
