ALTER TABLE agent_context_manifests
  ADD COLUMN context_contract_hash TEXT,
  ADD COLUMN context_cache_identity_version TEXT,
  ADD COLUMN layer_order JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(layer_order) = 'array'),
  ADD COLUMN execution_kind TEXT NOT NULL DEFAULT 'legacy' CHECK (execution_kind IN ('legacy', 'deterministic', 'model', 'worker'));

CREATE TABLE agent_context_contract_evaluations (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  context_manifest_id TEXT NOT NULL UNIQUE REFERENCES agent_context_manifests(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT NOT NULL REFERENCES agent_steps(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL,
  agent_role TEXT NOT NULL,
  execution_kind TEXT NOT NULL CHECK (execution_kind IN ('deterministic', 'model', 'worker')),
  evaluator_version TEXT NOT NULL,
  context_contract_version TEXT NOT NULL,
  context_contract_hash TEXT NOT NULL,
  context_hash TEXT NOT NULL,
  prompt_cache_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  classification TEXT NOT NULL CHECK (classification IN ('correct', 'unsafe-invalid')),
  findings JSONB NOT NULL CHECK (jsonb_typeof(findings) = 'array'),
  evaluation_hash TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE agent_model_calls
  ADD COLUMN context_evaluation_id TEXT REFERENCES agent_context_contract_evaluations(id);

ALTER TABLE agent_worker_invocations
  ADD COLUMN context_manifest_id TEXT REFERENCES agent_context_manifests(id),
  ADD COLUMN context_evaluation_id TEXT REFERENCES agent_context_contract_evaluations(id);

CREATE TRIGGER agent_context_contract_evaluations_are_append_only
  BEFORE UPDATE OR DELETE ON agent_context_contract_evaluations
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_context_contract_evaluations_run_idx
  ON agent_context_contract_evaluations (run_id, sequence);
