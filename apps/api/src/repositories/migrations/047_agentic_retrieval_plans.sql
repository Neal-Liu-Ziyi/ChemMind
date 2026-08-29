CREATE TABLE agent_agentic_retrieval_plans (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  run_state_version INTEGER NOT NULL CHECK (run_state_version > 0),
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  program_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  role_id TEXT NOT NULL,
  query_hash TEXT NOT NULL,
  research_mode TEXT NOT NULL,
  intent TEXT NOT NULL,
  plan JSONB NOT NULL CHECK (jsonb_typeof(plan) = 'object'),
  plan_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('planned', 'running', 'stopped', 'completed', 'failed')),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed = TRUE),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (run_id, idempotency_key)
);

CREATE TABLE agent_agentic_retrieval_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES agent_agentic_retrieval_plans(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  branch_id TEXT,
  event_type TEXT NOT NULL CHECK (event_type IN ('planned', 'started', 'observation', 'handoff', 'stopped', 'completed', 'failed')),
  payload JSONB NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  payload_hash TEXT NOT NULL,
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_agentic_retrieval_handoffs (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES agent_agentic_retrieval_plans(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL,
  worker_role TEXT NOT NULL,
  channel TEXT NOT NULL,
  plan_hash TEXT NOT NULL,
  handoff JSONB NOT NULL CHECK (jsonb_typeof(handoff) = 'object'),
  handoff_hash TEXT NOT NULL,
  source_refs JSONB NOT NULL CHECK (jsonb_typeof(source_refs) = 'array'),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_agentic_retrieval_plans_are_append_only
  BEFORE UPDATE OR DELETE ON agent_agentic_retrieval_plans
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_agentic_retrieval_events_are_append_only
  BEFORE UPDATE OR DELETE ON agent_agentic_retrieval_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_agentic_retrieval_handoffs_are_append_only
  BEFORE UPDATE OR DELETE ON agent_agentic_retrieval_handoffs
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_agentic_retrieval_plans_run_idx
  ON agent_agentic_retrieval_plans (run_id, sequence);
CREATE INDEX agent_agentic_retrieval_events_plan_idx
  ON agent_agentic_retrieval_events (plan_id, sequence);
CREATE INDEX agent_agentic_retrieval_handoffs_plan_idx
  ON agent_agentic_retrieval_handoffs (plan_id, sequence);
