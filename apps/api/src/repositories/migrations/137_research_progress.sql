CREATE TABLE research_progress_versions (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK(version>0),
  contract_version TEXT NOT NULL,
  context_hash TEXT NOT NULL,
  state JSONB NOT NULL,
  change_reason TEXT NOT NULL,
  actor TEXT NOT NULL,
  request_id TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(project_id,version),
  UNIQUE(project_id,request_id)
);
CREATE TRIGGER research_progress_versions_immutable BEFORE UPDATE ON research_progress_versions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
