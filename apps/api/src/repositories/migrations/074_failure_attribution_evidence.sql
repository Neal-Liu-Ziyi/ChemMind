ALTER TABLE agent_failure_attributions
  ADD COLUMN attribution_version TEXT NOT NULL DEFAULT 'failure-attribution-v1-legacy',
  ADD COLUMN evidence_contract_version TEXT NOT NULL DEFAULT 'failure-evidence-legacy',
  ADD COLUMN evidence JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(evidence) = 'object'),
  ADD COLUMN evidence_hash TEXT NOT NULL DEFAULT 'sha256:legacy',
  ADD COLUMN diagnostic_side_effect_level TEXT NOT NULL DEFAULT 'read-only' CHECK (diagnostic_side_effect_level = 'read-only'),
  ADD COLUMN recovery_preconditions JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(recovery_preconditions) = 'array'),
  ADD COLUMN environment_adequacy JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(environment_adequacy) = 'object');
