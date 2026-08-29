ALTER TABLE agent_requirements
  ADD COLUMN evidence_candidate_version_ids JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(evidence_candidate_version_ids) = 'array');

CREATE TABLE agent_requirement_review_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  requirement_id TEXT NOT NULL REFERENCES agent_requirements(id) ON DELETE CASCADE,
  from_status TEXT NOT NULL CHECK (from_status IN ('pending', 'verified', 'limited', 'failed')),
  to_status TEXT NOT NULL CHECK (to_status IN ('verified', 'limited', 'failed')),
  reason TEXT NOT NULL,
  evidence_artifact_ids JSONB NOT NULL CHECK (jsonb_typeof(evidence_artifact_ids) = 'array'),
  evidence_candidate_version_ids JSONB NOT NULL CHECK (jsonb_typeof(evidence_candidate_version_ids) = 'array'),
  actor_type TEXT NOT NULL CHECK (actor_type IN ('harness', 'researcher')),
  researcher_confirmed BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_requirement_review_events_are_append_only
  BEFORE UPDATE OR DELETE ON agent_requirement_review_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_requirement_review_events_run_idx
  ON agent_requirement_review_events (run_id, sequence);
