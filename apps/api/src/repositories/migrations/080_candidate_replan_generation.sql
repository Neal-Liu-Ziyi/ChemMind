CREATE TABLE agent_candidate_replan_generation_returns (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  action_id TEXT NOT NULL UNIQUE REFERENCES agent_candidate_actions(id) ON DELETE CASCADE,
  replan_return_id TEXT NOT NULL UNIQUE REFERENCES agent_candidate_replan_returns(id) ON DELETE CASCADE,
  replan_decision_id TEXT NOT NULL UNIQUE REFERENCES agent_candidate_replan_decisions(id) ON DELETE CASCADE,
  candidate_id TEXT NOT NULL REFERENCES agent_candidate_records(id) ON DELETE CASCADE,
  parent_candidate_version_id TEXT NOT NULL REFERENCES agent_candidate_versions(id) ON DELETE CASCADE,
  candidate_version_id TEXT NOT NULL UNIQUE REFERENCES agent_candidate_versions(id) ON DELETE CASCADE,
  original_finding_id TEXT NOT NULL REFERENCES agent_candidate_findings(id) ON DELETE CASCADE,
  verification_finding_id TEXT NOT NULL REFERENCES agent_candidate_findings(id) ON DELETE CASCADE,
  verification_action_id TEXT NOT NULL REFERENCES agent_candidate_actions(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  generator_version TEXT NOT NULL,
  generation_hash TEXT NOT NULL,
  verifier_version TEXT NOT NULL,
  verification_hash TEXT NOT NULL,
  changed_fields JSONB NOT NULL CHECK (jsonb_typeof(changed_fields) = 'array'),
  return_version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status = 'awaiting-researcher'),
  return_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_candidate_replan_generation_returns_are_append_only
  BEFORE UPDATE OR DELETE ON agent_candidate_replan_generation_returns
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_candidate_replan_generation_returns_run_idx ON agent_candidate_replan_generation_returns (run_id, sequence);
