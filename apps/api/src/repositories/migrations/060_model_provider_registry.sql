CREATE TABLE agent_model_provider_profiles (
  profile_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  status TEXT NOT NULL CHECK (status IN ('active', 'deprecated')),
  provider_kind TEXT NOT NULL CHECK (provider_kind IN ('general-llm', 'chemistry-model', 'deterministic-chemistry')),
  protocol TEXT NOT NULL,
  model_ref TEXT NOT NULL,
  deployment_status TEXT NOT NULL CHECK (deployment_status IN ('available', 'unavailable', 'disabled')),
  evaluation_status TEXT NOT NULL CHECK (evaluation_status IN ('passed', 'limited', 'unverified', 'failed')),
  capabilities JSONB NOT NULL CHECK (jsonb_typeof(capabilities) = 'array'),
  research_modes JSONB NOT NULL CHECK (jsonb_typeof(research_modes) = 'array'),
  data_classes JSONB NOT NULL CHECK (jsonb_typeof(data_classes) = 'array'),
  side_effect_levels JSONB NOT NULL CHECK (jsonb_typeof(side_effect_levels) = 'array'),
  data_boundary TEXT NOT NULL,
  credential_ref_type TEXT,
  endpoint_hash TEXT,
  fallback_group TEXT,
  priority INTEGER NOT NULL CHECK (priority >= 0 AND priority <= 1000),
  profile_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (profile_id, version)
);

CREATE TABLE agent_model_provider_routing_decisions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT REFERENCES agent_steps(id) ON DELETE SET NULL,
  context_manifest_id TEXT REFERENCES agent_context_manifests(id) ON DELETE SET NULL,
  router_version TEXT NOT NULL,
  operation TEXT NOT NULL,
  research_mode TEXT NOT NULL CHECK (research_mode IN ('reaction-optimization', 'reaction-discovery', 'mechanism')),
  side_effect_level TEXT NOT NULL CHECK (side_effect_level IN ('read-only', 'draft-only', 'researcher-confirmed', 'high-risk')),
  required_capabilities JSONB NOT NULL CHECK (jsonb_typeof(required_capabilities) = 'array'),
  data_classes JSONB NOT NULL CHECK (jsonb_typeof(data_classes) = 'array'),
  allowed_provider_kinds JSONB NOT NULL CHECK (jsonb_typeof(allowed_provider_kinds) = 'array'),
  allowed_evaluation_statuses JSONB NOT NULL CHECK (jsonb_typeof(allowed_evaluation_statuses) = 'array'),
  remote_provider_allowed BOOLEAN NOT NULL,
  fallback_allowed BOOLEAN NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('selected', 'blocked')),
  selected_profile_id TEXT,
  selected_profile_version INTEGER,
  fallback_profile_ids JSONB NOT NULL CHECK (jsonb_typeof(fallback_profile_ids) = 'array'),
  candidate_evaluations JSONB NOT NULL CHECK (jsonb_typeof(candidate_evaluations) = 'array'),
  reason_codes JSONB NOT NULL CHECK (jsonb_typeof(reason_codes) = 'array'),
  request_hash TEXT NOT NULL,
  decision_hash TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'harness',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((selected_profile_id IS NULL) = (selected_profile_version IS NULL)),
  FOREIGN KEY (selected_profile_id, selected_profile_version)
    REFERENCES agent_model_provider_profiles(profile_id, version)
);

ALTER TABLE agent_model_calls
  ADD COLUMN routing_decision_id TEXT
    REFERENCES agent_model_provider_routing_decisions(id) ON DELETE SET NULL;

CREATE TRIGGER agent_model_provider_profiles_are_append_only
  BEFORE UPDATE OR DELETE ON agent_model_provider_profiles
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER agent_model_provider_routing_decisions_are_append_only
  BEFORE UPDATE OR DELETE ON agent_model_provider_routing_decisions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_model_provider_routing_run_idx
  ON agent_model_provider_routing_decisions (run_id, sequence);

CREATE INDEX agent_model_provider_profiles_kind_idx
  ON agent_model_provider_profiles (provider_kind, created_at DESC);
