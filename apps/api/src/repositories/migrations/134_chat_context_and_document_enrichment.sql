CREATE TABLE chat_context_summaries (
  id BIGSERIAL PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  session_id TEXT NOT NULL REFERENCES research_chat_sessions(id),
  through_sequence BIGINT NOT NULL,
  version TEXT NOT NULL,
  summary JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(project_id,session_id,through_sequence,version)
);
CREATE TABLE literature_document_enrichments (
  extraction_id TEXT PRIMARY KEY REFERENCES literature_extractions(id),
  metadata JSONB NOT NULL DEFAULT '{}',
  removed_blocks JSONB NOT NULL DEFAULT '[]',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE literature_formula_transcriptions (
  extraction_id TEXT NOT NULL REFERENCES literature_extractions(id),
  block_id TEXT NOT NULL REFERENCES literature_content_blocks(id),
  asset_hash TEXT NOT NULL,
  result JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(extraction_id,block_id,asset_hash)
);
