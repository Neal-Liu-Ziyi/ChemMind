CREATE INDEX literature_chunks_keyword_idx ON literature_chunks USING GIN(to_tsvector('english',retrieval_text)) WHERE eligible;
