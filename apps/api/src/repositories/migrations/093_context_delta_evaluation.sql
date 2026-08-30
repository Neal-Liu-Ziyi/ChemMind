ALTER TABLE agent_context_deltas DROP CONSTRAINT agent_context_deltas_target_scope_type_check;
ALTER TABLE agent_context_deltas ADD CONSTRAINT agent_context_deltas_target_scope_type_check CHECK (target_scope_type IN ('run','project','program','agent-role','system'));

CREATE TABLE agent_context_delta_conflict_evaluations (
  sequence BIGSERIAL UNIQUE, id TEXT PRIMARY KEY,
  delta_id TEXT NOT NULL REFERENCES agent_context_deltas(id) ON DELETE CASCADE,
  evaluator_version TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('clear','duplicate','review-required')),
  conflict_item_ids JSONB NOT NULL CHECK (jsonb_typeof(conflict_item_ids)='array'),
  duplicate_item_ids JSONB NOT NULL CHECK (jsonb_typeof(duplicate_item_ids)='array'),
  context_collapse_risk BOOLEAN NOT NULL, comparisons JSONB NOT NULL CHECK (jsonb_typeof(comparisons)='array'),
  evaluation_hash TEXT NOT NULL UNIQUE, created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_context_delta_evaluation_cases (
  sequence BIGSERIAL UNIQUE, id TEXT PRIMARY KEY,
  delta_id TEXT NOT NULL REFERENCES agent_context_deltas(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  name TEXT NOT NULL, split TEXT NOT NULL CHECK (split='held-out'), expected_effect TEXT NOT NULL CHECK (expected_effect IN ('helpful','no-change','harmful')),
  baseline_outcome JSONB NOT NULL CHECK (jsonb_typeof(baseline_outcome)='object'),
  candidate_outcome JSONB NOT NULL CHECK (jsonb_typeof(candidate_outcome)='object'),
  conflict_evaluation_id TEXT NOT NULL REFERENCES agent_context_delta_conflict_evaluations(id),
  definition_hash TEXT NOT NULL UNIQUE, reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed), created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_context_delta_evaluation_runs (
  sequence BIGSERIAL UNIQUE, id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES agent_context_delta_evaluation_cases(id) ON DELETE CASCADE,
  delta_id TEXT NOT NULL REFERENCES agent_context_deltas(id) ON DELETE CASCADE,
  evaluator_version TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('passed','limited','failed')),
  harmful BOOLEAN NOT NULL, metrics JSONB NOT NULL CHECK (jsonb_typeof(metrics)='object'),
  gates JSONB NOT NULL CHECK (jsonb_typeof(gates)='object'), evaluation_hash TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL, researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed), created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_context_delta_evaluation_sets (
  sequence BIGSERIAL UNIQUE, id TEXT PRIMARY KEY,
  delta_id TEXT NOT NULL REFERENCES agent_context_deltas(id) ON DELETE CASCADE,
  evaluation_run_ids JSONB NOT NULL CHECK (jsonb_typeof(evaluation_run_ids)='array'),
  evaluator_version TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('passed','limited','failed')),
  metrics JSONB NOT NULL CHECK (jsonb_typeof(metrics)='object'), gates JSONB NOT NULL CHECK (jsonb_typeof(gates)='object'),
  set_hash TEXT NOT NULL UNIQUE, reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed), created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (jsonb_array_length(evaluation_run_ids)>=2)
);

CREATE TABLE agent_context_delta_rollbacks (
  sequence BIGSERIAL UNIQUE, id TEXT PRIMARY KEY,
  delta_id TEXT NOT NULL REFERENCES agent_context_deltas(id) ON DELETE CASCADE,
  playbook_item_id TEXT NOT NULL REFERENCES agent_playbook_items(id) ON DELETE RESTRICT,
  evaluation_set_id TEXT NOT NULL REFERENCES agent_context_delta_evaluation_sets(id),
  rollback_version TEXT NOT NULL, receipt JSONB NOT NULL CHECK (jsonb_typeof(receipt)='object'),
  rollback_hash TEXT NOT NULL UNIQUE, reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed), created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_context_reflections (
  sequence BIGSERIAL UNIQUE, id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL UNIQUE REFERENCES agent_runs(id) ON DELETE CASCADE,
  reflector_version TEXT NOT NULL, reflection_hash TEXT NOT NULL UNIQUE,
  lesson_count INTEGER NOT NULL CHECK (lesson_count>=0), delta_ids JSONB NOT NULL CHECK (jsonb_typeof(delta_ids)='array'),
  status TEXT NOT NULL CHECK (status IN ('completed','no-lessons')), created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_context_delta_conflict_evaluations_are_append_only BEFORE UPDATE OR DELETE ON agent_context_delta_conflict_evaluations FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_context_delta_evaluation_cases_are_append_only BEFORE UPDATE OR DELETE ON agent_context_delta_evaluation_cases FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_context_delta_evaluation_runs_are_append_only BEFORE UPDATE OR DELETE ON agent_context_delta_evaluation_runs FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_context_delta_evaluation_sets_are_append_only BEFORE UPDATE OR DELETE ON agent_context_delta_evaluation_sets FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_context_delta_rollbacks_are_append_only BEFORE UPDATE OR DELETE ON agent_context_delta_rollbacks FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_context_reflections_are_append_only BEFORE UPDATE OR DELETE ON agent_context_reflections FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE INDEX agent_context_delta_evaluations_delta_idx ON agent_context_delta_evaluation_runs(delta_id,sequence);
CREATE INDEX agent_context_delta_sets_delta_idx ON agent_context_delta_evaluation_sets(delta_id,sequence);
