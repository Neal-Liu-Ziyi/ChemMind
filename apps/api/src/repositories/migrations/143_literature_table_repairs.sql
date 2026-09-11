CREATE TABLE literature_table_repairs (
 extraction_id TEXT NOT NULL REFERENCES literature_extractions(id) ON DELETE CASCADE,
 block_id TEXT NOT NULL REFERENCES literature_content_blocks(id) ON DELETE CASCADE,
 profile_version TEXT NOT NULL,
 source_block_hash TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('accepted','needs-review','unavailable')),
 result JSONB NOT NULL,
 result_hash TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(extraction_id,block_id,profile_version,source_block_hash)
);
CREATE TRIGGER literature_table_repairs_immutable BEFORE UPDATE ON literature_table_repairs
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
