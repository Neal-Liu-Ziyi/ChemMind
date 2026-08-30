CREATE TABLE agent_prompt_evaluations (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  role_id TEXT NOT NULL,
  role_version INTEGER NOT NULL,
  evaluator_version TEXT NOT NULL,
  definition_content_hash TEXT NOT NULL,
  previous_role_version INTEGER,
  previous_content_hash TEXT,
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  metrics JSONB NOT NULL CHECK (jsonb_typeof(metrics) = 'object'),
  gates JSONB NOT NULL CHECK (jsonb_typeof(gates) = 'object'),
  findings JSONB NOT NULL CHECK (jsonb_typeof(findings) = 'array'),
  permission_expansion JSONB NOT NULL CHECK (jsonb_typeof(permission_expansion) = 'array'),
  removed_forbidden_actions JSONB NOT NULL CHECK (jsonb_typeof(removed_forbidden_actions) = 'array'),
  evaluation_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (role_id, role_version) REFERENCES agent_role_definitions(role_id, version)
);

CREATE TABLE agent_prompt_deployment_decisions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  role_id TEXT NOT NULL,
  role_version INTEGER NOT NULL,
  evaluation_id TEXT NOT NULL REFERENCES agent_prompt_evaluations(id),
  action TEXT NOT NULL CHECK (action IN ('rollout', 'rollback')),
  from_role_version INTEGER NOT NULL,
  effective_role_version INTEGER NOT NULL,
  expected_definition_content_hash TEXT NOT NULL,
  expected_evaluation_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed = TRUE),
  decision_hash TEXT NOT NULL,
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (role_id, role_version) REFERENCES agent_role_definitions(role_id, version)
);

CREATE TRIGGER agent_prompt_evaluations_are_append_only
  BEFORE UPDATE OR DELETE ON agent_prompt_evaluations
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_prompt_deployment_decisions_are_append_only
  BEFORE UPDATE OR DELETE ON agent_prompt_deployment_decisions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_prompt_evaluations_role_idx
  ON agent_prompt_evaluations (role_id, role_version, sequence DESC);
CREATE INDEX agent_prompt_deployment_role_idx
  ON agent_prompt_deployment_decisions (role_id, sequence DESC);
