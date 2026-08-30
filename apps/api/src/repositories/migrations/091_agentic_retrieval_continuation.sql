CREATE TABLE agent_agentic_retrieval_rounds (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES agent_agentic_retrieval_plans(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  round_number INTEGER NOT NULL CHECK (round_number BETWEEN 1 AND 3),
  parent_round_id TEXT REFERENCES agent_agentic_retrieval_rounds(id),
  plan_hash TEXT NOT NULL,
  query_hash TEXT NOT NULL,
  revision_hash TEXT,
  revision_strategy TEXT NOT NULL,
  preserved_criteria_hash TEXT NOT NULL,
  fusion_audit_id TEXT NOT NULL REFERENCES agent_retrieval_fusion_audits(id) ON DELETE CASCADE,
  fusion_verification_id TEXT NOT NULL REFERENCES agent_retrieval_fusion_verifications(id) ON DELETE CASCADE,
  source_refs JSONB NOT NULL CHECK (jsonb_typeof(source_refs) = 'array'),
  new_source_refs JSONB NOT NULL CHECK (jsonb_typeof(new_source_refs) = 'array'),
  cumulative_source_refs JSONB NOT NULL CHECK (jsonb_typeof(cumulative_source_refs) = 'array'),
  quality JSONB NOT NULL CHECK (jsonb_typeof(quality) = 'object'),
  cumulative_budget JSONB NOT NULL CHECK (jsonb_typeof(cumulative_budget) = 'object'),
  gates JSONB NOT NULL CHECK (jsonb_typeof(gates) = 'object'),
  action TEXT NOT NULL CHECK (action IN ('continue', 'complete', 'stop')),
  stop_reason TEXT,
  assessment_hash TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (plan_id, round_number),
  CHECK ((round_number = 1 AND parent_round_id IS NULL) OR (round_number > 1 AND parent_round_id IS NOT NULL)),
  CHECK ((action = 'continue' AND stop_reason IS NULL) OR (action <> 'continue' AND stop_reason IS NOT NULL))
);

ALTER TABLE agent_agentic_retrieval_outcomes
  ADD COLUMN round_count INTEGER NOT NULL DEFAULT 1 CHECK (round_count BETWEEN 1 AND 3),
  ADD COLUMN final_round_id TEXT REFERENCES agent_agentic_retrieval_rounds(id);

CREATE TRIGGER agent_agentic_retrieval_rounds_are_append_only
  BEFORE UPDATE OR DELETE ON agent_agentic_retrieval_rounds
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_agentic_retrieval_rounds_plan_idx
  ON agent_agentic_retrieval_rounds (plan_id, round_number);
CREATE INDEX agent_agentic_retrieval_rounds_run_idx
  ON agent_agentic_retrieval_rounds (run_id, sequence);
