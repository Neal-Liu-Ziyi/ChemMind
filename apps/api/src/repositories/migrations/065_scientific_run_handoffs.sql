CREATE TABLE agent_scientific_run_handoffs (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  source_run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  target_run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  analysis_candidate_id TEXT NOT NULL REFERENCES agent_candidate_records(id) ON DELETE CASCADE,
  analysis_candidate_version_id TEXT NOT NULL REFERENCES agent_candidate_versions(id) ON DELETE CASCADE,
  experiment_result_id TEXT NOT NULL,
  suggested_next_action TEXT NOT NULL,
  researcher_instruction TEXT NOT NULL,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (analysis_candidate_version_id),
  UNIQUE (target_run_id),
  CHECK (source_run_id <> target_run_id)
);

CREATE TRIGGER agent_scientific_run_handoffs_are_append_only
  BEFORE UPDATE OR DELETE ON agent_scientific_run_handoffs
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_scientific_run_handoffs_source_idx
  ON agent_scientific_run_handoffs (source_run_id, sequence);

CREATE INDEX agent_scientific_run_handoffs_target_idx
  ON agent_scientific_run_handoffs (target_run_id, sequence);
