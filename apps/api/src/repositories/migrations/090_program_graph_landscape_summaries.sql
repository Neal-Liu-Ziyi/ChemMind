CREATE TABLE agent_program_graph_landscape_summaries (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES research_programs(id) ON DELETE CASCADE,
  project_ids JSONB NOT NULL CHECK (jsonb_typeof(project_ids) = 'array'),
  information_cutoff TIMESTAMPTZ NOT NULL,
  node_ids JSONB NOT NULL CHECK (jsonb_typeof(node_ids) = 'array'),
  edge_ids JSONB NOT NULL CHECK (jsonb_typeof(edge_ids) = 'array'),
  source_refs JSONB NOT NULL CHECK (jsonb_typeof(source_refs) = 'array'),
  snapshot JSONB NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  snapshot_hash TEXT NOT NULL,
  summary JSONB NOT NULL CHECK (jsonb_typeof(summary) = 'object'),
  summary_hash TEXT NOT NULL,
  verification JSONB NOT NULL CHECK (jsonb_typeof(verification) = 'object'),
  verification_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status = 'awaiting-review'),
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed = TRUE),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (jsonb_array_length(project_ids) BETWEEN 1 AND 20),
  CHECK (jsonb_array_length(node_ids) BETWEEN 1 AND 1000),
  CHECK (jsonb_array_length(source_refs) > 0)
);

CREATE TABLE agent_program_graph_landscape_decisions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  summary_id TEXT NOT NULL UNIQUE REFERENCES agent_program_graph_landscape_summaries(id) ON DELETE CASCADE,
  program_id TEXT NOT NULL REFERENCES research_programs(id) ON DELETE CASCADE,
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected')),
  expected_summary_hash TEXT NOT NULL,
  expected_verification_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed = TRUE),
  decision_hash TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_program_graph_landscape_summaries_are_append_only
  BEFORE UPDATE OR DELETE ON agent_program_graph_landscape_summaries
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_program_graph_landscape_decisions_are_append_only
  BEFORE UPDATE OR DELETE ON agent_program_graph_landscape_decisions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_program_graph_landscape_program_idx
  ON agent_program_graph_landscape_summaries (program_id, sequence DESC);
CREATE INDEX agent_program_graph_landscape_decision_program_idx
  ON agent_program_graph_landscape_decisions (program_id, sequence DESC);
