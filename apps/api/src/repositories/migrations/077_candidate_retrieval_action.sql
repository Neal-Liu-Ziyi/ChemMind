CREATE TABLE agent_candidate_retrieval_returns (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  action_id TEXT NOT NULL UNIQUE REFERENCES agent_candidate_actions(id) ON DELETE CASCADE,
  candidate_id TEXT NOT NULL REFERENCES agent_candidate_records(id) ON DELETE CASCADE,
  candidate_version_id TEXT NOT NULL REFERENCES agent_candidate_versions(id) ON DELETE CASCADE,
  finding_id TEXT NOT NULL REFERENCES agent_candidate_findings(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT NOT NULL REFERENCES agent_steps(id) ON DELETE CASCADE,
  artifact_id TEXT NOT NULL REFERENCES agent_artifacts(id) ON DELETE CASCADE,
  approval_id TEXT NOT NULL REFERENCES agent_approval_requests(id) ON DELETE CASCADE,
  context_manifest_id TEXT NOT NULL REFERENCES agent_context_manifests(id) ON DELETE CASCADE,
  verification_report_id TEXT NOT NULL REFERENCES agent_verification_reports(id) ON DELETE CASCADE,
  tool_invocation_ids JSONB NOT NULL CHECK (jsonb_typeof(tool_invocation_ids) = 'array'),
  source_span_ids JSONB NOT NULL CHECK (jsonb_typeof(source_span_ids) = 'array'),
  query_hash TEXT NOT NULL,
  model_assisted BOOLEAN NOT NULL,
  return_version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status = 'draft-awaiting-review'),
  return_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_candidate_retrieval_returns_are_append_only
  BEFORE UPDATE OR DELETE ON agent_candidate_retrieval_returns
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_candidate_retrieval_returns_run_idx ON agent_candidate_retrieval_returns (run_id, sequence);
