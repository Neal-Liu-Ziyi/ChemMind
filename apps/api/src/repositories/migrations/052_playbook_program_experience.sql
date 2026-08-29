CREATE TABLE agent_playbook_items (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  scope_type TEXT NOT NULL CHECK (scope_type IN ('run', 'project', 'program', 'agent-role', 'system')),
  scope_id TEXT NOT NULL,
  program_id TEXT REFERENCES research_programs(id) ON DELETE CASCADE,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  run_id TEXT REFERENCES agent_runs(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  content TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 4000),
  applicability JSONB NOT NULL CHECK (jsonb_typeof(applicability) = 'object'),
  non_applicability JSONB NOT NULL CHECK (jsonb_typeof(non_applicability) = 'array'),
  counterexamples JSONB NOT NULL CHECK (jsonb_typeof(counterexamples) = 'array'),
  source_project_ids JSONB NOT NULL CHECK (jsonb_typeof(source_project_ids) = 'array'),
  source_run_ids JSONB NOT NULL CHECK (jsonb_typeof(source_run_ids) = 'array'),
  source_event_ids JSONB NOT NULL CHECK (jsonb_typeof(source_event_ids) = 'array'),
  source_artifact_ids JSONB NOT NULL CHECK (jsonb_typeof(source_artifact_ids) = 'array'),
  source_span_ids JSONB NOT NULL CHECK (jsonb_typeof(source_span_ids) = 'array'),
  supporting_record_ids JSONB NOT NULL CHECK (jsonb_typeof(supporting_record_ids) = 'array'),
  privacy_class TEXT NOT NULL CHECK (privacy_class IN ('private', 'project', 'program', 'de-identified', 'public')),
  confidence NUMERIC(5,4) NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  trust_level TEXT NOT NULL CHECK (trust_level IN ('candidate', 'verified', 'researcher-confirmed')),
  status TEXT NOT NULL CHECK (status IN ('candidate', 'active', 'conflicted', 'deprecated', 'superseded')),
  version INTEGER NOT NULL CHECK (version > 0),
  supersedes_item_id TEXT REFERENCES agent_playbook_items(id) ON DELETE RESTRICT,
  evaluation_version TEXT,
  researcher_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((scope_type = 'program' AND program_id IS NOT NULL)
    OR (scope_type = 'project' AND project_id IS NOT NULL)
    OR (scope_type = 'run' AND run_id IS NOT NULL)
    OR (scope_type IN ('agent-role', 'system'))),
  CHECK (jsonb_array_length(source_run_ids) + jsonb_array_length(source_event_ids)
    + jsonb_array_length(source_artifact_ids) + jsonb_array_length(source_span_ids)
    + jsonb_array_length(supporting_record_ids) > 0)
);

CREATE TABLE agent_playbook_item_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES agent_playbook_items(id) ON DELETE CASCADE,
  scope_type TEXT NOT NULL,
  scope_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('created', 'activated', 'helpful', 'harmful', 'neutral', 'not-applicable', 'conflict', 'deprecated', 'superseded', 'rollback')),
  payload JSONB NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  researcher_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_playbook_items_are_append_only
  BEFORE UPDATE OR DELETE ON agent_playbook_items
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_playbook_item_events_are_append_only
  BEFORE UPDATE OR DELETE ON agent_playbook_item_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_playbook_items_scope_idx
  ON agent_playbook_items (scope_type, scope_id, status, sequence);
CREATE INDEX agent_playbook_items_program_idx
  ON agent_playbook_items (program_id, category, status, sequence);
CREATE INDEX agent_playbook_item_events_item_idx
  ON agent_playbook_item_events (item_id, sequence);
