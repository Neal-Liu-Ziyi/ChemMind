CREATE TABLE agent_workflow_advance_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  research_mode TEXT NOT NULL CHECK (research_mode IN ('reaction-optimization', 'reaction-discovery', 'mechanism')),
  protocol_id TEXT NOT NULL,
  protocol_version INTEGER NOT NULL,
  run_state_version_before INTEGER NOT NULL,
  run_state_version_after INTEGER NOT NULL,
  stage_id TEXT,
  stage_index INTEGER,
  action TEXT NOT NULL,
  reason_code TEXT NOT NULL,
  reason TEXT NOT NULL,
  decision_hash TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('executed', 'awaiting-researcher', 'researcher-input-required', 'blocked', 'complete', 'terminal', 'failed')),
  result_hash TEXT NOT NULL,
  error_code TEXT,
  created_by TEXT NOT NULL DEFAULT 'harness',
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_research_mode_evaluation_cases (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  research_mode TEXT NOT NULL CHECK (research_mode IN ('reaction-optimization', 'reaction-discovery', 'mechanism')),
  protocol_id TEXT NOT NULL,
  protocol_version INTEGER NOT NULL,
  scenario TEXT NOT NULL CHECK (scenario IN ('plan-boundary', 'experiment-boundary')),
  split TEXT NOT NULL CHECK (split IN ('calibration', 'held-out')),
  canonical_snapshot JSONB NOT NULL CHECK (jsonb_typeof(canonical_snapshot) = 'object'),
  expected_action TEXT NOT NULL,
  case_hash TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (research_mode, scenario, split)
);

CREATE TABLE agent_research_mode_evaluation_runs (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES agent_research_mode_evaluation_cases(id) ON DELETE CASCADE,
  research_mode TEXT NOT NULL,
  protocol_id TEXT NOT NULL,
  protocol_version INTEGER NOT NULL,
  split TEXT NOT NULL CHECK (split IN ('calibration', 'held-out')),
  action TEXT NOT NULL,
  decision_hash TEXT NOT NULL,
  gates JSONB NOT NULL CHECK (jsonb_typeof(gates) = 'object'),
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  external_calls JSONB NOT NULL CHECK (jsonb_typeof(external_calls) = 'object'),
  evaluation_hash TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_research_mode_evaluation_sets (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  evaluation_run_ids JSONB NOT NULL CHECK (jsonb_typeof(evaluation_run_ids) = 'array'),
  mode_coverage JSONB NOT NULL CHECK (jsonb_typeof(mode_coverage) = 'object'),
  min_cases_per_mode INTEGER NOT NULL CHECK (min_cases_per_mode >= 2),
  gates JSONB NOT NULL CHECK (jsonb_typeof(gates) = 'object'),
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  set_hash TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_workflow_advance_events_are_append_only
BEFORE UPDATE OR DELETE ON agent_workflow_advance_events
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_research_mode_evaluation_cases_are_append_only
BEFORE UPDATE OR DELETE ON agent_research_mode_evaluation_cases
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_research_mode_evaluation_runs_are_append_only
BEFORE UPDATE OR DELETE ON agent_research_mode_evaluation_runs
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_research_mode_evaluation_sets_are_append_only
BEFORE UPDATE OR DELETE ON agent_research_mode_evaluation_sets
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_workflow_advance_events_run_idx
ON agent_workflow_advance_events (run_id, sequence);
CREATE INDEX agent_research_mode_evaluation_cases_mode_idx
ON agent_research_mode_evaluation_cases (research_mode, sequence);
