CREATE TABLE agent_conversation_threads (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL UNIQUE REFERENCES projects(id) ON DELETE CASCADE,
  program_id TEXT NOT NULL REFERENCES research_programs(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 240),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_conversation_messages (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES agent_conversation_threads(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('researcher', 'harness')),
  message_type TEXT NOT NULL CHECK (message_type IN ('request', 'intake-summary', 'status', 'decision', 'blocker')),
  content TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 10000),
  source_refs JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(source_refs) = 'array'),
  content_hash TEXT NOT NULL,
  hidden_reasoning_included BOOLEAN NOT NULL DEFAULT FALSE CHECK (NOT hidden_reasoning_included),
  created_by TEXT NOT NULL CHECK (created_by IN ('researcher', 'harness')),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (char_length(idempotency_key) BETWEEN 1 AND 240),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_research_intakes (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES agent_conversation_threads(id) ON DELETE CASCADE,
  request_message_id TEXT NOT NULL UNIQUE REFERENCES agent_conversation_messages(id) ON DELETE RESTRICT,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  program_id TEXT NOT NULL REFERENCES research_programs(id) ON DELETE CASCADE,
  intake_version TEXT NOT NULL,
  request_privacy TEXT NOT NULL CHECK (request_privacy IN ('private-local', 'public-safe')),
  research_mode TEXT NOT NULL CHECK (research_mode IN ('reaction-optimization', 'reaction-discovery', 'mechanism')),
  draft_brief JSONB NOT NULL CHECK (jsonb_typeof(draft_brief) = 'object'),
  draft_hash TEXT NOT NULL,
  model_execution_used BOOLEAN NOT NULL DEFAULT FALSE CHECK (NOT model_execution_used),
  external_network_used BOOLEAN NOT NULL DEFAULT FALSE CHECK (NOT external_network_used),
  scientific_authority BOOLEAN NOT NULL DEFAULT FALSE CHECK (NOT scientific_authority),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (char_length(idempotency_key) BETWEEN 1 AND 240),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_research_intake_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  intake_id TEXT NOT NULL REFERENCES agent_research_intakes(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'request-created', 'brief-approved', 'run-created', 'plan-created',
    'plan-approved', 'plan-rejected', 'discovery-started',
    'discovery-completed', 'discovery-blocked', 'local-retrieval-started',
    'local-retrieval-completed', 'local-retrieval-blocked', 'workflow-advanced'
  )),
  status TEXT NOT NULL CHECK (status IN (
    'brief-review', 'plan-review', 'discovery-ready', 'source-review',
    'local-retrieval-ready', 'scientific-review', 'blocked', 'completed'
  )),
  research_brief_id TEXT REFERENCES research_briefs(id) ON DELETE RESTRICT,
  research_brief_version INTEGER CHECK (research_brief_version IS NULL OR research_brief_version > 0),
  run_id TEXT REFERENCES agent_runs(id) ON DELETE RESTRICT,
  online_search_id TEXT REFERENCES agent_online_literature_searches(id) ON DELETE RESTRICT,
  artifact_ids JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(artifact_ids) = 'array'),
  blocker_code TEXT,
  summary TEXT NOT NULL CHECK (char_length(summary) BETWEEN 1 AND 4000),
  details JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  event_hash TEXT NOT NULL,
  created_by TEXT NOT NULL CHECK (created_by IN ('researcher', 'harness')),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (char_length(idempotency_key) BETWEEN 1 AND 240),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_conversation_threads_are_append_only
  BEFORE UPDATE OR DELETE ON agent_conversation_threads
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_conversation_messages_are_append_only
  BEFORE UPDATE OR DELETE ON agent_conversation_messages
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_research_intakes_are_append_only
  BEFORE UPDATE OR DELETE ON agent_research_intakes
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_research_intake_events_are_append_only
  BEFORE UPDATE OR DELETE ON agent_research_intake_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_conversation_messages_thread_idx
  ON agent_conversation_messages (thread_id, sequence);
CREATE INDEX agent_research_intakes_thread_idx
  ON agent_research_intakes (thread_id, sequence);
CREATE INDEX agent_research_intake_events_intake_idx
  ON agent_research_intake_events (intake_id, sequence);
