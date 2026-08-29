CREATE TABLE agent_proposal_experiment_links (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  proposal_candidate_id TEXT NOT NULL REFERENCES agent_candidate_records(id) ON DELETE CASCADE,
  proposal_candidate_version_id TEXT NOT NULL REFERENCES agent_candidate_versions(id) ON DELETE CASCADE,
  experiment_id TEXT NOT NULL,
  research_candidate_id TEXT NOT NULL,
  hypothesis_id TEXT NOT NULL,
  proposal_hash TEXT NOT NULL,
  execution_authority TEXT NOT NULL CHECK (execution_authority = 'researcher-only'),
  created_by TEXT NOT NULL DEFAULT 'harness',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (proposal_candidate_version_id),
  UNIQUE (project_id, experiment_id),
  FOREIGN KEY (project_id, hypothesis_id) REFERENCES hypotheses(project_id, id)
);

CREATE TRIGGER agent_proposal_experiment_links_are_append_only
  BEFORE UPDATE OR DELETE ON agent_proposal_experiment_links
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_proposal_experiment_links_run_idx
  ON agent_proposal_experiment_links (run_id, sequence);
