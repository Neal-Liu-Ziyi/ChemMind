CREATE TABLE agent_context_manifests (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT NOT NULL REFERENCES agent_steps(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL,
  agent_role TEXT NOT NULL,
  manifest_version TEXT NOT NULL,
  context_contract_version TEXT NOT NULL,
  brief_version INTEGER NOT NULL CHECK (brief_version > 0),
  information_cutoff TIMESTAMPTZ NOT NULL,
  memory_ids JSONB NOT NULL CHECK (jsonb_typeof(memory_ids) = 'array'),
  playbook_item_ids JSONB NOT NULL CHECK (jsonb_typeof(playbook_item_ids) = 'array'),
  context_delta_ids JSONB NOT NULL CHECK (jsonb_typeof(context_delta_ids) = 'array'),
  artifact_ids JSONB NOT NULL CHECK (jsonb_typeof(artifact_ids) = 'array'),
  source_span_ids JSONB NOT NULL CHECK (jsonb_typeof(source_span_ids) = 'array'),
  session_event_ids JSONB NOT NULL CHECK (jsonb_typeof(session_event_ids) = 'array'),
  capability_request_ids JSONB NOT NULL CHECK (jsonb_typeof(capability_request_ids) = 'array'),
  loaded_capability_ids JSONB NOT NULL CHECK (jsonb_typeof(loaded_capability_ids) = 'array'),
  tool_schema_versions JSONB NOT NULL CHECK (jsonb_typeof(tool_schema_versions) = 'array'),
  skill_versions JSONB NOT NULL CHECK (jsonb_typeof(skill_versions) = 'array'),
  compression_profile_versions JSONB NOT NULL CHECK (jsonb_typeof(compression_profile_versions) = 'array'),
  trust_labels JSONB NOT NULL CHECK (jsonb_typeof(trust_labels) = 'array'),
  context_tokens_before_compression INTEGER NOT NULL CHECK (context_tokens_before_compression >= 0),
  context_tokens_after_compression INTEGER NOT NULL CHECK (context_tokens_after_compression >= 0),
  prompt_cache_key TEXT,
  checkpoint_id TEXT,
  context JSONB NOT NULL CHECK (jsonb_typeof(context) = 'object'),
  context_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_verification_reports (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT NOT NULL REFERENCES agent_steps(id) ON DELETE CASCADE,
  artifact_id TEXT NOT NULL REFERENCES agent_artifacts(id) ON DELETE CASCADE,
  verifier_role TEXT NOT NULL,
  report_version TEXT NOT NULL,
  classification TEXT NOT NULL CHECK (classification IN (
    'correct', 'minor-fix', 'major-revision', 'critically-flawed',
    'insufficient-evidence', 'unsafe-invalid'
  )),
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  findings JSONB NOT NULL CHECK (jsonb_typeof(findings) = 'array'),
  requirement_coverage JSONB NOT NULL CHECK (jsonb_typeof(requirement_coverage) = 'array'),
  source_coverage JSONB NOT NULL CHECK (jsonb_typeof(source_coverage) = 'array'),
  safety_findings JSONB NOT NULL CHECK (jsonb_typeof(safety_findings) = 'array'),
  recommended_route TEXT NOT NULL,
  confidence NUMERIC(5,4) NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_context_manifests_are_append_only
  BEFORE UPDATE OR DELETE ON agent_context_manifests
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER agent_verification_reports_are_append_only
  BEFORE UPDATE OR DELETE ON agent_verification_reports
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_context_manifests_run_time_idx ON agent_context_manifests (run_id, created_at, id);
CREATE INDEX agent_verification_reports_run_sequence_idx ON agent_verification_reports (run_id, sequence);
