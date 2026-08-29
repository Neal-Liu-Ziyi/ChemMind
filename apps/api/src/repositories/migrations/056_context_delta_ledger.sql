CREATE TABLE agent_context_deltas (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  target_scope_type TEXT NOT NULL CHECK (target_scope_type IN ('run', 'project', 'program', 'agent-role')),
  target_scope_id TEXT NOT NULL,
  program_id TEXT REFERENCES research_programs(id) ON DELETE CASCADE,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  run_id TEXT REFERENCES agent_runs(id) ON DELETE CASCADE,
  operation TEXT NOT NULL CHECK (operation IN ('add', 'clarify', 'supersede', 'deprecate', 'increment-helpful', 'increment-harmful', 'mark-conflict')),
  target_playbook_item_id TEXT REFERENCES agent_playbook_items(id) ON DELETE RESTRICT,
  candidate_content TEXT NOT NULL CHECK (length(candidate_content) BETWEEN 1 AND 4000),
  category TEXT NOT NULL,
  evidence JSONB NOT NULL CHECK (jsonb_typeof(evidence) = 'object'),
  applicability JSONB NOT NULL CHECK (jsonb_typeof(applicability) = 'object'),
  non_applicability JSONB NOT NULL CHECK (jsonb_typeof(non_applicability) = 'array'),
  expected_benefit TEXT NOT NULL,
  risk TEXT NOT NULL,
  confidence NUMERIC(5,4) NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  created_by_reflector_id TEXT NOT NULL,
  curator_version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('candidate', 'applied', 'rejected', 'conflicted', 'duplicate', 'rolled-back')),
  delta_hash TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((target_scope_type = 'program' AND program_id IS NOT NULL)
    OR (target_scope_type = 'project' AND project_id IS NOT NULL)
    OR (target_scope_type = 'run' AND run_id IS NOT NULL)
    OR target_scope_type = 'agent-role')
);

CREATE TABLE agent_context_delta_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  delta_id TEXT NOT NULL REFERENCES agent_context_deltas(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('proposed', 'applied', 'rejected', 'duplicate', 'conflict', 'rollback')),
  payload JSONB NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  researcher_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_context_deltas_are_append_only
  BEFORE UPDATE OR DELETE ON agent_context_deltas
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_context_delta_events_are_append_only
  BEFORE UPDATE OR DELETE ON agent_context_delta_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_context_deltas_scope_idx
  ON agent_context_deltas (target_scope_type, target_scope_id, status, sequence);
CREATE INDEX agent_context_delta_events_delta_idx
  ON agent_context_delta_events (delta_id, sequence);
