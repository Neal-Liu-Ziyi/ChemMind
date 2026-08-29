CREATE TABLE agent_candidate_actions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  candidate_id TEXT NOT NULL REFERENCES agent_candidate_records(id) ON DELETE CASCADE,
  candidate_version_id TEXT NOT NULL REFERENCES agent_candidate_versions(id) ON DELETE CASCADE,
  finding_id TEXT NOT NULL UNIQUE REFERENCES agent_candidate_findings(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  action_version TEXT NOT NULL,
  route TEXT NOT NULL CHECK (route IN ('awaiting-researcher', 'revise', 'replan', 'regenerate', 'retrieve', 'block')),
  allowed_fields JSONB NOT NULL CHECK (jsonb_typeof(allowed_fields) = 'array'),
  budget JSONB NOT NULL CHECK (jsonb_typeof(budget) = 'object'),
  attempt_number INTEGER NOT NULL CHECK (attempt_number >= 0),
  request_hash TEXT NOT NULL,
  reason_code TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_candidate_action_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  action_id TEXT NOT NULL REFERENCES agent_candidate_actions(id) ON DELETE CASCADE,
  candidate_id TEXT NOT NULL REFERENCES agent_candidate_records(id) ON DELETE CASCADE,
  candidate_version_id TEXT NOT NULL REFERENCES agent_candidate_versions(id) ON DELETE CASCADE,
  finding_id TEXT NOT NULL REFERENCES agent_candidate_findings(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('queued', 'waiting-for-adapter', 'awaiting-researcher', 'blocked', 'started', 'completed', 'no-progress', 'failed', 'cancelled')),
  from_status TEXT,
  to_status TEXT NOT NULL CHECK (to_status IN ('queued', 'waiting-for-adapter', 'awaiting-researcher', 'blocked', 'running', 'completed', 'failed', 'cancelled')),
  result JSONB NOT NULL CHECK (jsonb_typeof(result) = 'object'),
  result_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('harness', 'researcher', 'reviser', 'planner', 'generator', 'retrieval-worker')),
  researcher_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_candidate_actions_are_append_only
  BEFORE UPDATE OR DELETE ON agent_candidate_actions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_candidate_action_events_are_append_only
  BEFORE UPDATE OR DELETE ON agent_candidate_action_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_candidate_actions_run_idx ON agent_candidate_actions (run_id, sequence);
CREATE INDEX agent_candidate_actions_candidate_idx ON agent_candidate_actions (candidate_id, sequence);
CREATE INDEX agent_candidate_action_events_action_idx ON agent_candidate_action_events (action_id, sequence);
