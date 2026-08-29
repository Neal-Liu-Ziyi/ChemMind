CREATE TABLE agent_graph_nodes (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('document', 'source-span', 'molecule', 'reaction', 'condition', 'hypothesis', 'evidence', 'experiment', 'mechanism', 'memory')),
  entity_key TEXT NOT NULL,
  label TEXT NOT NULL,
  properties JSONB NOT NULL CHECK (jsonb_typeof(properties) = 'object'),
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  program_id TEXT NOT NULL,
  source_run_id TEXT REFERENCES agent_runs(id) ON DELETE SET NULL,
  source_refs JSONB NOT NULL CHECK (jsonb_typeof(source_refs) = 'array'),
  information_cutoff TIMESTAMPTZ,
  trust_level TEXT NOT NULL CHECK (trust_level IN ('untrusted', 'agent-derived', 'verified', 'researcher-confirmed', 'system')),
  status TEXT NOT NULL CHECK (status IN ('active', 'superseded', 'retired')),
  content_hash TEXT NOT NULL,
  created_by TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed = TRUE),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (program_id, entity_type, entity_key, content_hash)
);

CREATE TABLE agent_graph_edges (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  source_node_id TEXT NOT NULL REFERENCES agent_graph_nodes(id) ON DELETE CASCADE,
  target_node_id TEXT NOT NULL REFERENCES agent_graph_nodes(id) ON DELETE CASCADE,
  relationship_type TEXT NOT NULL CHECK (relationship_type IN ('mentions', 'contains', 'similar-to', 'uses', 'produces', 'has-condition', 'supports', 'contradicts', 'derived-from', 'tested-by', 'inhibits', 'competes-with', 'follows', 'supersedes')),
  properties JSONB NOT NULL CHECK (jsonb_typeof(properties) = 'object'),
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  program_id TEXT NOT NULL,
  source_run_id TEXT REFERENCES agent_runs(id) ON DELETE SET NULL,
  source_refs JSONB NOT NULL CHECK (jsonb_typeof(source_refs) = 'array'),
  information_cutoff TIMESTAMPTZ,
  status TEXT NOT NULL CHECK (status IN ('active', 'superseded', 'retired')),
  content_hash TEXT NOT NULL,
  created_by TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed = TRUE),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (source_node_id <> target_node_id),
  UNIQUE (source_node_id, target_node_id, relationship_type, content_hash)
);

CREATE TABLE agent_graph_query_audits (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  program_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  role_id TEXT NOT NULL,
  information_cutoff TIMESTAMPTZ NOT NULL,
  query_text TEXT NOT NULL,
  query_hash TEXT NOT NULL,
  start_node_ids JSONB NOT NULL CHECK (jsonb_typeof(start_node_ids) = 'array'),
  relationship_types JSONB NOT NULL CHECK (jsonb_typeof(relationship_types) = 'array'),
  max_hops INTEGER NOT NULL CHECK (max_hops BETWEEN 0 AND 3),
  max_nodes INTEGER NOT NULL CHECK (max_nodes BETWEEN 1 AND 200),
  returned_node_ids JSONB NOT NULL CHECK (jsonb_typeof(returned_node_ids) = 'array'),
  returned_edge_ids JSONB NOT NULL CHECK (jsonb_typeof(returned_edge_ids) = 'array'),
  snapshot_hash TEXT NOT NULL,
  created_by TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed = TRUE),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (run_id, idempotency_key)
);

CREATE TRIGGER agent_graph_nodes_are_append_only
  BEFORE UPDATE OR DELETE ON agent_graph_nodes
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_graph_edges_are_append_only
  BEFORE UPDATE OR DELETE ON agent_graph_edges
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_graph_query_audits_are_append_only
  BEFORE UPDATE OR DELETE ON agent_graph_query_audits
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_graph_nodes_scope_idx
  ON agent_graph_nodes (program_id, project_id, entity_type, status, sequence);
CREATE INDEX agent_graph_nodes_key_idx
  ON agent_graph_nodes (program_id, entity_type, entity_key);
CREATE INDEX agent_graph_edges_source_idx
  ON agent_graph_edges (source_node_id, relationship_type, status, sequence);
CREATE INDEX agent_graph_edges_target_idx
  ON agent_graph_edges (target_node_id, relationship_type, status, sequence);
CREATE INDEX agent_graph_query_audits_run_idx
  ON agent_graph_query_audits (run_id, sequence);
