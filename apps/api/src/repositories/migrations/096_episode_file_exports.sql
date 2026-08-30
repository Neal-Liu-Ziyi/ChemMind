CREATE TABLE agent_episode_file_exports (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  episode_id TEXT NOT NULL REFERENCES agent_episode_packages(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  export_version TEXT NOT NULL,
  episode_manifest_hash TEXT NOT NULL,
  file_manifest JSONB NOT NULL CHECK (jsonb_typeof(file_manifest) = 'array'),
  file_count INTEGER NOT NULL CHECK (file_count = 13),
  total_bytes BIGINT NOT NULL CHECK (total_bytes >= 0 AND total_bytes <= 52428800),
  bundle_hash TEXT NOT NULL,
  storage_ref TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (episode_id, bundle_hash)
);

CREATE TRIGGER agent_episode_file_exports_are_append_only
BEFORE UPDATE OR DELETE ON agent_episode_file_exports
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_episode_file_exports_run_idx
ON agent_episode_file_exports (run_id, sequence);

CREATE INDEX agent_episode_file_exports_episode_idx
ON agent_episode_file_exports (episode_id, sequence);
