CREATE TABLE agent_agentic_retrieval_outcomes (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES agent_agentic_retrieval_plans(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('running', 'stopped', 'completed', 'failed')),
  stop_reason TEXT,
  observations JSONB NOT NULL CHECK (jsonb_typeof(observations) = 'array'),
  source_refs JSONB NOT NULL CHECK (jsonb_typeof(source_refs) = 'array'),
  tool_calls INTEGER NOT NULL CHECK (tool_calls >= 0),
  tokens INTEGER NOT NULL CHECK (tokens >= 0),
  elapsed_seconds INTEGER NOT NULL CHECK (elapsed_seconds >= 0),
  evidence_coverage NUMERIC NOT NULL CHECK (evidence_coverage >= 0 AND evidence_coverage <= 1),
  outcome_hash TEXT NOT NULL,
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_agentic_retrieval_outcomes_are_append_only
  BEFORE UPDATE OR DELETE ON agent_agentic_retrieval_outcomes
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_agentic_retrieval_outcomes_plan_idx
  ON agent_agentic_retrieval_outcomes (plan_id, sequence);
