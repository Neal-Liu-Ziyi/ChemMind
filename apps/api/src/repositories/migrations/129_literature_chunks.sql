CREATE TABLE literature_chunk_sets (
 id TEXT PRIMARY KEY,
 extraction_id TEXT NOT NULL REFERENCES literature_extractions(id) ON DELETE CASCADE,
 profile JSONB NOT NULL,
 profile_hash TEXT NOT NULL,
 source_hash TEXT NOT NULL,
 summary JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(extraction_id,profile_hash)
);
CREATE TABLE literature_text_representations (
 id TEXT PRIMARY KEY,
 extraction_id TEXT NOT NULL REFERENCES literature_extractions(id) ON DELETE CASCADE,
 block_id TEXT NOT NULL REFERENCES literature_content_blocks(id) ON DELETE CASCADE,
 annotation_id TEXT,
 cell_id TEXT,
 kind TEXT NOT NULL,
 text_content TEXT NOT NULL,
 text_hash TEXT NOT NULL,
 locators JSONB NOT NULL,
 provenance JSONB NOT NULL
);
CREATE TABLE literature_chunks (
 id TEXT PRIMARY KEY,
 set_id TEXT NOT NULL REFERENCES literature_chunk_sets(id) ON DELETE CASCADE,
 ordinal INTEGER NOT NULL,
 kind TEXT NOT NULL,
 section_path JSONB NOT NULL,
 retrieval_text TEXT NOT NULL,
 text_hash TEXT NOT NULL,
 token_count INTEGER NOT NULL,
 members JSONB NOT NULL,
 context_members JSONB NOT NULL,
 segments JSONB NOT NULL,
 source_objects JSONB NOT NULL,
 issues JSONB NOT NULL,
 eligible BOOLEAN NOT NULL,
 UNIQUE(set_id,ordinal)
);
CREATE TRIGGER literature_chunk_sets_immutable BEFORE UPDATE ON literature_chunk_sets FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER literature_text_representations_immutable BEFORE UPDATE ON literature_text_representations FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER literature_chunks_immutable BEFORE UPDATE ON literature_chunks FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
