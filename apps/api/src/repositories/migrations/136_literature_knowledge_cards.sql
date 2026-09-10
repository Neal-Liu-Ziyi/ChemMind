CREATE TABLE literature_knowledge_cards (
  chunk_set_id TEXT PRIMARY KEY REFERENCES literature_chunk_sets(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES literature_documents(id) ON DELETE CASCADE,
  extraction_id TEXT NOT NULL REFERENCES literature_extractions(id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  card JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE literature_card_assessments (
  chunk_set_id TEXT NOT NULL REFERENCES literature_knowledge_cards(chunk_set_id) ON DELETE CASCADE,
  query_hash TEXT NOT NULL,
  result JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(chunk_set_id,query_hash)
);
