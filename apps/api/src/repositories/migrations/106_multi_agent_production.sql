ALTER TABLE agent_team_returns
  DROP CONSTRAINT agent_team_returns_status_check,
  ADD CONSTRAINT agent_team_returns_status_check
    CHECK (status IN ('completed', 'partial', 'failed', 'blocked', 'cancelled'));

ALTER TABLE agent_team_events
  DROP CONSTRAINT agent_team_events_event_type_check,
  ADD CONSTRAINT agent_team_events_event_type_check
    CHECK (event_type IN (
      'planned', 'running', 'task-created', 'task-running', 'task-retrying',
      'handoff', 'return', 'verified', 'completed', 'partial', 'failed',
      'blocked', 'cancel-requested', 'cancelled', 'unsafe-invalid'
    ));

CREATE TABLE agent_team_task_attempts (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES agent_team_plans(id) ON DELETE CASCADE,
  task_id TEXT NOT NULL REFERENCES agent_team_tasks(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  attempt_number INTEGER NOT NULL CHECK (attempt_number BETWEEN 1 AND 5),
  status TEXT NOT NULL CHECK (status IN ('completed', 'partial', 'failed', 'blocked', 'cancelled', 'unsafe-invalid')),
  strategy_hash TEXT NOT NULL,
  objective_hash TEXT NOT NULL,
  context_manifest_id TEXT REFERENCES agent_context_manifests(id) ON DELETE RESTRICT,
  return_id TEXT NOT NULL REFERENCES agent_team_returns(id) ON DELETE RESTRICT,
  sandbox_ids JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(sandbox_ids) = 'array'),
  tool_invocation_ids JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(tool_invocation_ids) = 'array'),
  worker_invocation_ids JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(worker_invocation_ids) = 'array'),
  error_code TEXT,
  receipt_hash TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'harness' CHECK (created_by = 'harness'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (task_id, attempt_number)
);

CREATE TABLE agent_team_merge_verifications (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES agent_team_plans(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  merge_hash TEXT NOT NULL,
  return_ids JSONB NOT NULL CHECK (jsonb_typeof(return_ids) = 'array'),
  verifier_version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('passed', 'limited', 'failed')),
  classification TEXT NOT NULL CHECK (classification IN ('correct', 'limited', 'unsafe-invalid')),
  findings JSONB NOT NULL CHECK (jsonb_typeof(findings) = 'array'),
  gates JSONB NOT NULL CHECK (jsonb_typeof(gates) = 'object'),
  verification_hash TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'verifier-auditor' CHECK (created_by = 'verifier-auditor'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (plan_id, merge_hash, verification_hash)
);

CREATE TABLE agent_team_cancellation_requests (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES agent_team_plans(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  request_hash TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'researcher' CHECK (created_by = 'researcher'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_team_retry_decisions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES agent_team_plans(id) ON DELETE CASCADE,
  task_id TEXT NOT NULL REFERENCES agent_team_tasks(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  previous_return_id TEXT NOT NULL REFERENCES agent_team_returns(id) ON DELETE RESTRICT,
  attempt_number INTEGER NOT NULL CHECK (attempt_number BETWEEN 2 AND 5),
  changed_strategy TEXT NOT NULL CHECK (char_length(changed_strategy) BETWEEN 1 AND 2000),
  revised_objective TEXT CHECK (revised_objective IS NULL OR char_length(revised_objective) BETWEEN 1 AND 4000),
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  decision_hash TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'researcher' CHECK (created_by = 'researcher'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (task_id, attempt_number)
);

CREATE TRIGGER agent_team_task_attempts_are_append_only BEFORE UPDATE OR DELETE ON agent_team_task_attempts FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_team_merge_verifications_are_append_only BEFORE UPDATE OR DELETE ON agent_team_merge_verifications FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_team_cancellation_requests_are_append_only BEFORE UPDATE OR DELETE ON agent_team_cancellation_requests FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_team_retry_decisions_are_append_only BEFORE UPDATE OR DELETE ON agent_team_retry_decisions FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_team_task_attempts_plan_idx ON agent_team_task_attempts (plan_id, sequence);
CREATE INDEX agent_team_merge_verifications_plan_idx ON agent_team_merge_verifications (plan_id, sequence);
CREATE INDEX agent_team_cancellation_requests_plan_idx ON agent_team_cancellation_requests (plan_id, sequence);
CREATE INDEX agent_team_retry_decisions_plan_idx ON agent_team_retry_decisions (plan_id, sequence);
