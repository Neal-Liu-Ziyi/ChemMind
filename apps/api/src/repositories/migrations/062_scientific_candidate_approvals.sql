ALTER TABLE agent_workflow_stage_instances
  ADD COLUMN candidate_version_ids JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(candidate_version_ids) = 'array');

CREATE TABLE agent_scientific_candidate_approvals (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  candidate_id TEXT NOT NULL REFERENCES agent_candidate_records(id) ON DELETE CASCADE,
  candidate_version_id TEXT NOT NULL REFERENCES agent_candidate_versions(id) ON DELETE CASCADE,
  approval_type TEXT NOT NULL CHECK (approval_type IN ('experiment-proposal', 'result-analysis')),
  requested_action TEXT NOT NULL,
  rationale TEXT NOT NULL,
  risk_level TEXT NOT NULL,
  required_reviewer TEXT NOT NULL CHECK (required_reviewer = 'researcher'),
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  decision_reason TEXT,
  researcher_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  requested_by_role TEXT NOT NULL,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_by TEXT,
  decided_at TIMESTAMPTZ,
  idempotency_key TEXT NOT NULL UNIQUE,
  UNIQUE (candidate_version_id, approval_type)
);

CREATE TABLE agent_scientific_candidate_approval_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  approval_id TEXT NOT NULL REFERENCES agent_scientific_candidate_approvals(id) ON DELETE CASCADE,
  candidate_id TEXT NOT NULL REFERENCES agent_candidate_records(id) ON DELETE CASCADE,
  candidate_version_id TEXT NOT NULL REFERENCES agent_candidate_versions(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('requested', 'approved', 'rejected', 'cancelled')),
  actor_type TEXT NOT NULL CHECK (actor_type IN ('harness', 'researcher')),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_scientific_candidate_approval_events_are_append_only
  BEFORE UPDATE OR DELETE ON agent_scientific_candidate_approval_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_scientific_candidate_approvals_run_idx
  ON agent_scientific_candidate_approvals (run_id, status, requested_at);

CREATE INDEX agent_scientific_candidate_approval_events_run_idx
  ON agent_scientific_candidate_approval_events (run_id, sequence);
