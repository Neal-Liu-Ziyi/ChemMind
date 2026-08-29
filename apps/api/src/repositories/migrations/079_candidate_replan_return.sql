CREATE TABLE agent_candidate_replan_returns (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  action_id TEXT NOT NULL UNIQUE REFERENCES agent_candidate_actions(id) ON DELETE CASCADE,
  candidate_id TEXT NOT NULL REFERENCES agent_candidate_records(id) ON DELETE CASCADE,
  candidate_version_id TEXT NOT NULL REFERENCES agent_candidate_versions(id) ON DELETE CASCADE,
  finding_id TEXT NOT NULL REFERENCES agent_candidate_findings(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  research_brief_id TEXT NOT NULL REFERENCES research_briefs(id) ON DELETE CASCADE,
  research_brief_version INTEGER NOT NULL CHECK (research_brief_version > 0),
  workflow_protocol_id TEXT NOT NULL,
  workflow_protocol_version INTEGER NOT NULL CHECK (workflow_protocol_version > 0),
  run_state_version INTEGER NOT NULL CHECK (run_state_version > 0),
  planner_version TEXT NOT NULL,
  plan JSONB NOT NULL CHECK (jsonb_typeof(plan) = 'object'),
  plan_hash TEXT NOT NULL,
  verifier_version TEXT NOT NULL,
  verification_hash TEXT NOT NULL,
  return_version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status = 'draft-awaiting-review'),
  return_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_candidate_replan_decisions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  replan_return_id TEXT NOT NULL UNIQUE REFERENCES agent_candidate_replan_returns(id) ON DELETE CASCADE,
  action_id TEXT NOT NULL UNIQUE REFERENCES agent_candidate_actions(id) ON DELETE CASCADE,
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected')),
  expected_plan_hash TEXT NOT NULL,
  expected_verification_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  decision_hash TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_candidate_replan_returns_are_append_only
  BEFORE UPDATE OR DELETE ON agent_candidate_replan_returns
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_candidate_replan_decisions_are_append_only
  BEFORE UPDATE OR DELETE ON agent_candidate_replan_decisions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_candidate_replan_returns_run_idx ON agent_candidate_replan_returns (run_id, sequence);
