CREATE TABLE literature_extractions (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES literature_documents(id) ON DELETE CASCADE,
  requested_project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  source_sha256 TEXT NOT NULL,
  profile JSONB NOT NULL,
  profile_hash TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('queued','running','completed','failed')),
  quality_state TEXT,
  summary JSONB NOT NULL DEFAULT '{}',
  issues JSONB NOT NULL DEFAULT '[]',
  storage_path TEXT,
  output_hash TEXT,
  error_message TEXT,
  lease_token TEXT,
  lease_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  UNIQUE(document_id,source_sha256,profile_hash)
);
CREATE INDEX literature_extractions_queue ON literature_extractions(state,created_at);
CREATE TABLE literature_content_blocks (
  id TEXT PRIMARY KEY,
  extraction_id TEXT NOT NULL REFERENCES literature_extractions(id) ON DELETE CASCADE,
  source_ref TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  kind TEXT NOT NULL,
  parent_id TEXT,
  section_path JSONB NOT NULL DEFAULT '[]',
  content JSONB NOT NULL,
  locators JSONB NOT NULL,
  annotations JSONB NOT NULL DEFAULT '[]',
  content_hash TEXT NOT NULL,
  UNIQUE(extraction_id,source_ref)
);
CREATE TABLE literature_block_links (
  id TEXT PRIMARY KEY,
  extraction_id TEXT NOT NULL REFERENCES literature_extractions(id) ON DELETE CASCADE,
  from_block_id TEXT NOT NULL REFERENCES literature_content_blocks(id) ON DELETE CASCADE,
  to_block_id TEXT REFERENCES literature_content_blocks(id) ON DELETE CASCADE,
  relation TEXT NOT NULL,
  status TEXT NOT NULL,
  mention TEXT,
  candidates JSONB NOT NULL DEFAULT '[]'
);
CREATE TRIGGER literature_extractions_completed_immutable BEFORE UPDATE ON literature_extractions
  FOR EACH ROW WHEN (OLD.state='completed') EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER literature_content_blocks_immutable BEFORE UPDATE ON literature_content_blocks
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER literature_block_links_immutable BEFORE UPDATE ON literature_block_links
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
