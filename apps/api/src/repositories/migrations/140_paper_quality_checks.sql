CREATE TABLE paper_quality_checks (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  input_hash TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  report JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(project_id,input_hash,policy_version)
);
CREATE TRIGGER paper_quality_checks_immutable BEFORE UPDATE ON paper_quality_checks
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
