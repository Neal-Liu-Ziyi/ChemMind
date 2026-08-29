CREATE TABLE agent_candidate_generator_profiles (
  sequence BIGSERIAL UNIQUE,
  profile_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  profile_version TEXT NOT NULL,
  adapter_type TEXT NOT NULL CHECK (adapter_type IN ('deterministic', 'model-assisted')),
  artifact_type TEXT NOT NULL,
  routes JSONB NOT NULL CHECK (jsonb_typeof(routes) = 'array'),
  required_input_types JSONB NOT NULL CHECK (jsonb_typeof(required_input_types) = 'array'),
  allowed_output_fields JSONB NOT NULL CHECK (jsonb_typeof(allowed_output_fields) = 'array'),
  generator_version TEXT NOT NULL,
  verifier_version TEXT NOT NULL,
  trust_level TEXT NOT NULL CHECK (trust_level IN ('untrusted', 'trusted', 'evaluated')),
  evaluation_status TEXT NOT NULL CHECK (evaluation_status IN ('unverified', 'passed', 'failed')),
  status TEXT NOT NULL CHECK (status IN ('active', 'retired', 'revoked')),
  priority INTEGER NOT NULL,
  model_execution BOOLEAN NOT NULL,
  tool_execution BOOLEAN NOT NULL,
  profile_hash TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (profile_id, version)
);

CREATE TABLE agent_candidate_generator_routing_decisions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  action_id TEXT NOT NULL REFERENCES agent_candidate_actions(id) ON DELETE CASCADE,
  candidate_id TEXT NOT NULL REFERENCES agent_candidate_records(id) ON DELETE CASCADE,
  candidate_version_id TEXT NOT NULL REFERENCES agent_candidate_versions(id) ON DELETE CASCADE,
  finding_id TEXT NOT NULL REFERENCES agent_candidate_findings(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  router_version TEXT NOT NULL,
  route TEXT NOT NULL,
  artifact_type TEXT NOT NULL,
  required_input_types JSONB NOT NULL CHECK (jsonb_typeof(required_input_types) = 'array'),
  status TEXT NOT NULL CHECK (status IN ('selected', 'blocked')),
  candidate_decisions JSONB NOT NULL CHECK (jsonb_typeof(candidate_decisions) = 'array'),
  selected_profile_id TEXT,
  selected_profile_version INTEGER,
  selected_profile_hash TEXT,
  fallback_allowed BOOLEAN NOT NULL CHECK (fallback_allowed = FALSE),
  reason_codes JSONB NOT NULL CHECK (jsonb_typeof(reason_codes) = 'array'),
  routing_hash TEXT NOT NULL,
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((status = 'selected' AND selected_profile_id IS NOT NULL AND selected_profile_version IS NOT NULL AND selected_profile_hash IS NOT NULL)
    OR (status = 'blocked' AND selected_profile_id IS NULL AND selected_profile_version IS NULL AND selected_profile_hash IS NULL)),
  FOREIGN KEY (selected_profile_id, selected_profile_version)
    REFERENCES agent_candidate_generator_profiles(profile_id, version)
);

CREATE TRIGGER agent_candidate_generator_profiles_are_append_only
  BEFORE UPDATE OR DELETE ON agent_candidate_generator_profiles
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_candidate_generator_routing_decisions_are_append_only
  BEFORE UPDATE OR DELETE ON agent_candidate_generator_routing_decisions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_candidate_generator_profiles_status_idx ON agent_candidate_generator_profiles (status, artifact_type, sequence);
CREATE INDEX agent_candidate_generator_routing_run_idx ON agent_candidate_generator_routing_decisions (run_id, sequence);

ALTER TABLE agent_candidate_regeneration_returns
  ADD COLUMN generator_routing_decision_id TEXT REFERENCES agent_candidate_generator_routing_decisions(id) ON DELETE RESTRICT;
ALTER TABLE agent_candidate_replan_generation_returns
  ADD COLUMN generator_routing_decision_id TEXT REFERENCES agent_candidate_generator_routing_decisions(id) ON DELETE RESTRICT;
ALTER TABLE agent_candidate_critical_generation_returns
  ADD COLUMN generator_routing_decision_id TEXT REFERENCES agent_candidate_generator_routing_decisions(id) ON DELETE RESTRICT;
