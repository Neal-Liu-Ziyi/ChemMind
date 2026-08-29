CREATE TABLE agent_context_compression_profiles (
  id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  status TEXT NOT NULL CHECK (status IN ('evaluation', 'disabled')),
  profile_type TEXT NOT NULL CHECK (profile_type IN ('history', 'observation')),
  agent_role TEXT NOT NULL,
  observation_type TEXT,
  guidelines JSONB NOT NULL CHECK (jsonb_typeof(guidelines) = 'array'),
  preserved_invariant_types JSONB NOT NULL CHECK (jsonb_typeof(preserved_invariant_types) = 'array'),
  removed_categories JSONB NOT NULL CHECK (jsonb_typeof(removed_categories) = 'array'),
  preservation_contract_version TEXT NOT NULL,
  parent_version INTEGER,
  content_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (id, version),
  CHECK (jsonb_array_length(guidelines) BETWEEN 1 AND 40),
  CHECK (jsonb_array_length(preserved_invariant_types) BETWEEN 1 AND 20),
  CHECK ((version = 1 AND parent_version IS NULL) OR (version > 1 AND parent_version = version - 1))
);

CREATE TABLE agent_context_compression_records (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  compression_type TEXT NOT NULL CHECK (compression_type IN ('history', 'observation')),
  context_manifest_id TEXT NOT NULL REFERENCES agent_context_manifests(id) ON DELETE CASCADE,
  compressor_kind TEXT NOT NULL CHECK (compressor_kind IN ('deterministic', 'model')),
  compressor_provider TEXT,
  compressor_model_version TEXT,
  source_event_ids JSONB NOT NULL CHECK (jsonb_typeof(source_event_ids) = 'array'),
  preservation_contract_version TEXT NOT NULL,
  preservation_contract_hash TEXT NOT NULL,
  preserved_invariant_types JSONB NOT NULL CHECK (jsonb_typeof(preserved_invariant_types) = 'array'),
  removed_categories JSONB NOT NULL CHECK (jsonb_typeof(removed_categories) = 'array'),
  input_hash TEXT NOT NULL,
  output_hash TEXT NOT NULL,
  tokens_before INTEGER NOT NULL CHECK (tokens_before > 0),
  tokens_after INTEGER NOT NULL CHECK (tokens_after >= 0 AND tokens_after <= tokens_before),
  validation_status TEXT NOT NULL CHECK (validation_status IN ('passed', 'failed')),
  checkpoint_id TEXT REFERENCES agent_context_checkpoints(id),
  external_calls JSONB NOT NULL CHECK (jsonb_typeof(external_calls) = 'object'),
  record_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, profile_version)
    REFERENCES agent_context_compression_profiles(id, version),
  UNIQUE (context_manifest_id, compression_type)
);

CREATE TRIGGER agent_context_compression_profiles_are_append_only
  BEFORE UPDATE OR DELETE ON agent_context_compression_profiles
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_context_compression_records_are_append_only
  BEFORE UPDATE OR DELETE ON agent_context_compression_records
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_context_compression_profiles_status_idx
  ON agent_context_compression_profiles (status, profile_type, agent_role, id, version DESC);
CREATE INDEX agent_context_compression_records_run_idx
  ON agent_context_compression_records (run_id, sequence);
CREATE INDEX agent_context_compression_records_profile_idx
  ON agent_context_compression_records (profile_id, profile_version, sequence DESC);
