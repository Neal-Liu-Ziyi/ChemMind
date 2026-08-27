CREATE TABLE agent_draft_promotions (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  evidence_draft_artifact_id TEXT NOT NULL REFERENCES agent_artifacts(id),
  hypothesis_draft_artifact_id TEXT NOT NULL REFERENCES agent_artifacts(id),
  structured_draft_artifact_id TEXT NOT NULL REFERENCES agent_artifacts(id),
  evidence_id TEXT NOT NULL REFERENCES evidence_records(id),
  hypothesis_id TEXT NOT NULL REFERENCES hypotheses(id),
  reaction_ids JSONB NOT NULL CHECK (jsonb_typeof(reaction_ids) = 'array'),
  status TEXT NOT NULL CHECK (status IN ('completed', 'rejected')),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (run_id)
);

CREATE TRIGGER agent_draft_promotions_are_append_only
  BEFORE UPDATE OR DELETE ON agent_draft_promotions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_draft_promotions_project_time_idx ON agent_draft_promotions (project_id, created_at DESC);
