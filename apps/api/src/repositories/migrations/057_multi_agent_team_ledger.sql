CREATE TABLE agent_team_plans (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  program_id TEXT NOT NULL,
  supervisor_agent_id TEXT NOT NULL,
  objective TEXT NOT NULL CHECK (length(objective) BETWEEN 1 AND 4000),
  plan JSONB NOT NULL CHECK (jsonb_typeof(plan) = 'object'),
  plan_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('planned', 'running', 'completed', 'partial', 'failed', 'blocked')),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed = TRUE),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (run_id, idempotency_key)
);

CREATE TABLE agent_team_tasks (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES agent_team_plans(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  task_key TEXT NOT NULL,
  worker_role TEXT NOT NULL,
  objective TEXT NOT NULL,
  input_refs JSONB NOT NULL CHECK (jsonb_typeof(input_refs) = 'array'),
  allowed_tools JSONB NOT NULL CHECK (jsonb_typeof(allowed_tools) = 'array'),
  allowed_skills JSONB NOT NULL CHECK (jsonb_typeof(allowed_skills) = 'array'),
  shared_memory_ids JSONB NOT NULL CHECK (jsonb_typeof(shared_memory_ids) = 'array'),
  output_schema TEXT NOT NULL,
  max_tokens INTEGER NOT NULL CHECK (max_tokens >= 128),
  max_tool_calls INTEGER NOT NULL CHECK (max_tool_calls >= 0),
  max_duration_seconds INTEGER NOT NULL CHECK (max_duration_seconds >= 1),
  side_effect_level TEXT NOT NULL,
  information_cutoff TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('planned', 'running', 'returned', 'failed', 'blocked')),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (plan_id, task_key)
);

CREATE TABLE agent_team_handoffs (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES agent_team_plans(id) ON DELETE CASCADE,
  task_id TEXT NOT NULL REFERENCES agent_team_tasks(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  handoff JSONB NOT NULL CHECK (jsonb_typeof(handoff) = 'object'),
  handoff_hash TEXT NOT NULL,
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_team_returns (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES agent_team_plans(id) ON DELETE CASCADE,
  task_id TEXT NOT NULL REFERENCES agent_team_tasks(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('completed', 'partial', 'failed', 'blocked')),
  return_artifact JSONB NOT NULL CHECK (jsonb_typeof(return_artifact) = 'object'),
  source_artifact_ids JSONB NOT NULL CHECK (jsonb_typeof(source_artifact_ids) = 'array'),
  source_span_ids JSONB NOT NULL CHECK (jsonb_typeof(source_span_ids) = 'array'),
  findings JSONB NOT NULL CHECK (jsonb_typeof(findings) = 'array'),
  unknowns JSONB NOT NULL CHECK (jsonb_typeof(unknowns) = 'array'),
  conflicts JSONB NOT NULL CHECK (jsonb_typeof(conflicts) = 'array'),
  return_hash TEXT NOT NULL,
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (task_id, idempotency_key)
);

CREATE TABLE agent_team_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES agent_team_plans(id) ON DELETE CASCADE,
  task_id TEXT REFERENCES agent_team_tasks(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('planned', 'running', 'task-created', 'handoff', 'return', 'completed', 'partial', 'failed', 'blocked')),
  payload JSONB NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  payload_hash TEXT NOT NULL,
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_team_plans_are_append_only
  BEFORE UPDATE OR DELETE ON agent_team_plans
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_team_tasks_are_append_only
  BEFORE UPDATE OR DELETE ON agent_team_tasks
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_team_handoffs_are_append_only
  BEFORE UPDATE OR DELETE ON agent_team_handoffs
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_team_returns_are_append_only
  BEFORE UPDATE OR DELETE ON agent_team_returns
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_team_events_are_append_only
  BEFORE UPDATE OR DELETE ON agent_team_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_team_plans_run_idx ON agent_team_plans (run_id, sequence);
CREATE INDEX agent_team_tasks_plan_idx ON agent_team_tasks (plan_id, sequence);
CREATE INDEX agent_team_handoffs_plan_idx ON agent_team_handoffs (plan_id, sequence);
CREATE INDEX agent_team_returns_plan_idx ON agent_team_returns (plan_id, sequence);
CREATE INDEX agent_team_events_plan_idx ON agent_team_events (plan_id, sequence);
