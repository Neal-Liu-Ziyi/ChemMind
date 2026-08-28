CREATE TABLE agent_memory_relations (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  source_memory_id TEXT NOT NULL REFERENCES agent_memory_items(id) ON DELETE CASCADE,
  target_memory_id TEXT NOT NULL REFERENCES agent_memory_items(id) ON DELETE CASCADE,
  relationship_type TEXT NOT NULL CHECK (relationship_type IN ('supersedes', 'supports', 'contradicts', 'derived-from')),
  rationale TEXT NOT NULL,
  source_refs JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(source_refs) = 'array'),
  run_id TEXT REFERENCES agent_runs(id) ON DELETE SET NULL,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  program_id TEXT,
  created_by TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed = TRUE),
  idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (source_memory_id <> target_memory_id),
  UNIQUE (source_memory_id, target_memory_id, relationship_type),
  UNIQUE (run_id, idempotency_key)
);

INSERT INTO agent_memory_relations (
  id, source_memory_id, target_memory_id, relationship_type, rationale,
  source_refs, run_id, project_id, program_id, created_by,
  researcher_confirmed, idempotency_key, created_at
)
SELECT
  'MER-BACKFILL-' || memory.id,
  memory.id,
  memory.supersedes_memory_id,
  'supersedes',
  'Backfilled from the researcher-confirmed Memory promotion lineage.',
  jsonb_build_array(memory.supersedes_memory_id),
  memory.created_in_run_id,
  memory.project_id,
  memory.program_id,
  COALESCE(memory.created_by_agent_id, 'researcher'),
  TRUE,
  'backfill-supersedes:' || memory.id,
  memory.created_at
FROM agent_memory_items memory
WHERE memory.supersedes_memory_id IS NOT NULL
ON CONFLICT (source_memory_id, target_memory_id, relationship_type) DO NOTHING;

ALTER TABLE agent_memory_manifests
  ADD COLUMN base_candidate_ids JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(base_candidate_ids) = 'array'),
  ADD COLUMN relationship_edges JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(relationship_edges) = 'array'),
  ADD COLUMN required_related_ids JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(required_related_ids) = 'array'),
  ADD COLUMN relationship_overflow_ids JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(relationship_overflow_ids) = 'array'),
  ADD COLUMN relationship_excluded JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(relationship_excluded) = 'array'),
  ADD COLUMN relationship_review_reasons JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(relationship_review_reasons) = 'array'),
  ADD COLUMN relationship_token_budget INTEGER NOT NULL DEFAULT 64 CHECK (relationship_token_budget >= 64),
  ADD COLUMN relationship_expansion_tokens INTEGER NOT NULL DEFAULT 0 CHECK (relationship_expansion_tokens >= 0),
  ADD COLUMN relationship_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN relationship_hash TEXT NOT NULL DEFAULT 'sha256:4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945';

CREATE TRIGGER agent_memory_relations_are_append_only
  BEFORE UPDATE OR DELETE ON agent_memory_relations
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_memory_relations_source_idx
  ON agent_memory_relations (source_memory_id, relationship_type, sequence);
CREATE INDEX agent_memory_relations_target_idx
  ON agent_memory_relations (target_memory_id, relationship_type, sequence);
CREATE INDEX agent_memory_relations_run_idx
  ON agent_memory_relations (run_id, sequence);
