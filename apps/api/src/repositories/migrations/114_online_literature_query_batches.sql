ALTER TABLE agent_online_literature_searches
  ADD COLUMN query_variants JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(query_variants) = 'array' AND jsonb_array_length(query_variants) <= 3);
