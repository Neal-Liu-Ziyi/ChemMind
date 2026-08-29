CREATE TABLE agent_candidate_records (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  artifact_type TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('run', 'project')),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_candidate_versions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  candidate_id TEXT NOT NULL REFERENCES agent_candidate_records(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT NOT NULL REFERENCES agent_steps(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK (version > 0),
  parent_version_id TEXT REFERENCES agent_candidate_versions(id) ON DELETE RESTRICT,
  artifact_id TEXT REFERENCES agent_artifacts(id) ON DELETE SET NULL,
  artifact_type TEXT NOT NULL,
  content JSONB NOT NULL CHECK (jsonb_typeof(content) = 'object'),
  content_hash TEXT NOT NULL,
  source_span_ids JSONB NOT NULL CHECK (jsonb_typeof(source_span_ids) = 'array'),
  changed_fields JSONB NOT NULL CHECK (jsonb_typeof(changed_fields) = 'array'),
  verifier_finding_ids JSONB NOT NULL CHECK (jsonb_typeof(verifier_finding_ids) = 'array'),
  revision_type TEXT CHECK (revision_type IS NULL OR revision_type IN ('initial', 'minor-fix', 'major-revision', 'regeneration')),
  change_reason TEXT NOT NULL,
  created_by_agent_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (candidate_id, version)
);

CREATE TABLE agent_candidate_findings (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  candidate_id TEXT NOT NULL REFERENCES agent_candidate_records(id) ON DELETE CASCADE,
  candidate_version_id TEXT NOT NULL REFERENCES agent_candidate_versions(id) ON DELETE CASCADE,
  classification TEXT NOT NULL CHECK (classification IN ('correct', 'minor-fix', 'major-revision', 'critically-flawed', 'insufficient-evidence', 'unsafe-invalid')),
  route TEXT NOT NULL CHECK (route IN ('awaiting-researcher', 'revise', 'replan', 'regenerate', 'retrieve', 'block')),
  status TEXT NOT NULL CHECK (status IN ('open', 'closed')),
  findings JSONB NOT NULL CHECK (jsonb_typeof(findings) = 'array'),
  finding_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_candidate_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  candidate_id TEXT NOT NULL REFERENCES agent_candidate_records(id) ON DELETE CASCADE,
  candidate_version_id TEXT REFERENCES agent_candidate_versions(id) ON DELETE CASCADE,
  finding_id TEXT REFERENCES agent_candidate_findings(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('created', 'version-created', 'verified', 'routed', 'finding-closed', 'researcher-escalated', 'blocked')),
  payload JSONB NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_candidate_records_are_append_only
  BEFORE UPDATE OR DELETE ON agent_candidate_records
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_candidate_versions_are_append_only
  BEFORE UPDATE OR DELETE ON agent_candidate_versions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_candidate_findings_are_append_only
  BEFORE UPDATE OR DELETE ON agent_candidate_findings
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_candidate_events_are_append_only
  BEFORE UPDATE OR DELETE ON agent_candidate_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_candidate_records_run_idx
  ON agent_candidate_records (run_id, sequence);
CREATE INDEX agent_candidate_versions_candidate_idx
  ON agent_candidate_versions (candidate_id, version, sequence);
CREATE INDEX agent_candidate_findings_candidate_idx
  ON agent_candidate_findings (candidate_id, status, sequence);
CREATE INDEX agent_candidate_events_candidate_idx
  ON agent_candidate_events (candidate_id, sequence);
