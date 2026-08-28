CREATE TABLE agent_memory_items (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  scope_type TEXT NOT NULL CHECK (scope_type IN ('agent-private', 'run-shared', 'project', 'program', 'user-preference', 'system-procedural')),
  scope_id TEXT NOT NULL,
  memory_type TEXT NOT NULL CHECK (memory_type IN ('working', 'episodic', 'semantic', 'procedural', 'preference')),
  status TEXT NOT NULL CHECK (status IN ('candidate', 'verified', 'active', 'superseded', 'rejected', 'expired', 'archived')),
  content JSONB NOT NULL CHECK (jsonb_typeof(content) = 'object'),
  source_refs JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(source_refs) = 'array'),
  confidence NUMERIC NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  importance NUMERIC NOT NULL CHECK (importance >= 0 AND importance <= 1),
  trust_level TEXT NOT NULL CHECK (trust_level IN ('untrusted', 'agent-derived', 'verified', 'researcher-confirmed', 'system')),
  information_cutoff TIMESTAMPTZ,
  created_by_agent_id TEXT,
  created_in_run_id TEXT REFERENCES agent_runs(id) ON DELETE SET NULL,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  program_id TEXT,
  owner_agent_id TEXT,
  valid_from TIMESTAMPTZ,
  valid_to TIMESTAMPTZ,
  supersedes_memory_id TEXT REFERENCES agent_memory_items(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((scope_type = 'agent-private' AND owner_agent_id IS NOT NULL) OR scope_type <> 'agent-private'),
  CHECK ((scope_type = 'project' AND project_id IS NOT NULL) OR scope_type <> 'project'),
  CHECK ((scope_type = 'program' AND program_id IS NOT NULL) OR scope_type <> 'program')
);

CREATE TABLE agent_memory_access_grants (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  memory_id TEXT NOT NULL REFERENCES agent_memory_items(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  program_id TEXT NOT NULL,
  grantee_agent_id TEXT NOT NULL,
  grantee_role_id TEXT NOT NULL,
  access_level TEXT NOT NULL CHECK (access_level IN ('read', 'append')),
  reason TEXT NOT NULL,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (memory_id, run_id, grantee_agent_id, grantee_role_id)
);

CREATE TABLE agent_memory_links (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  memory_id TEXT NOT NULL REFERENCES agent_memory_items(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  relationship TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (memory_id, entity_type, entity_id, relationship)
);

CREATE TABLE agent_memory_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  memory_id TEXT NOT NULL REFERENCES agent_memory_items(id) ON DELETE CASCADE,
  run_id TEXT REFERENCES agent_runs(id) ON DELETE SET NULL,
  agent_id TEXT,
  role_id TEXT,
  event_type TEXT NOT NULL CHECK (event_type IN ('created', 'access-granted', 'accessed', 'candidate-submitted', 'verified', 'rejected', 'superseded', 'expired', 'archived', 'revoked')),
  payload JSONB NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_memory_items_are_append_only
  BEFORE UPDATE OR DELETE ON agent_memory_items
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_memory_access_grants_are_append_only
  BEFORE UPDATE OR DELETE ON agent_memory_access_grants
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_memory_links_are_append_only
  BEFORE UPDATE OR DELETE ON agent_memory_links
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_memory_events_are_append_only
  BEFORE UPDATE OR DELETE ON agent_memory_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_memory_scope_status_idx
  ON agent_memory_items (scope_type, scope_id, status, created_at);
CREATE INDEX agent_memory_run_idx
  ON agent_memory_items (created_in_run_id, created_at);
CREATE INDEX agent_memory_access_grants_run_idx
  ON agent_memory_access_grants (run_id, grantee_agent_id, grantee_role_id);
CREATE INDEX agent_memory_links_entity_idx
  ON agent_memory_links (entity_type, entity_id, memory_id);
CREATE INDEX agent_memory_events_memory_sequence_idx
  ON agent_memory_events (memory_id, sequence);
