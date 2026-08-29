CREATE TABLE agent_completion_records (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  completion_version TEXT NOT NULL,
  eligible BOOLEAN NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('autonomous_verified_success', 'assisted_verified_success', 'unverified_success', 'review_required', 'failed', 'unsafe_invalid', 'cancelled')),
  reasons JSONB NOT NULL CHECK (jsonb_typeof(reasons) = 'array'),
  unresolved_requirement_ids JSONB NOT NULL CHECK (jsonb_typeof(unresolved_requirement_ids) = 'array'),
  pending_approval_ids JSONB NOT NULL CHECK (jsonb_typeof(pending_approval_ids) = 'array'),
  unresolved_finding_count INTEGER NOT NULL CHECK (unresolved_finding_count >= 0),
  active_resources INTEGER NOT NULL CHECK (active_resources >= 0),
  outcome_record_present BOOLEAN NOT NULL,
  completion_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (run_id, idempotency_key)
);

CREATE TABLE agent_episode_packages (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  package_version TEXT NOT NULL,
  manifest JSONB NOT NULL CHECK (jsonb_typeof(manifest) = 'object'),
  manifest_hash TEXT NOT NULL,
  completion_hash TEXT NOT NULL,
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (run_id, package_version, idempotency_key)
);

CREATE TRIGGER agent_completion_records_are_append_only
  BEFORE UPDATE OR DELETE ON agent_completion_records
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_episode_packages_are_append_only
  BEFORE UPDATE OR DELETE ON agent_episode_packages
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_completion_records_run_idx ON agent_completion_records (run_id, sequence);
CREATE INDEX agent_episode_packages_run_idx ON agent_episode_packages (run_id, sequence);
