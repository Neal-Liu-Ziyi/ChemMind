CREATE TABLE literature_chunk_vectors (
  chunk_id TEXT NOT NULL REFERENCES literature_chunks(id) ON DELETE CASCADE,
  profile_hash TEXT NOT NULL,
  input_hash TEXT NOT NULL,
  dimensions INTEGER NOT NULL CHECK(dimensions BETWEEN 2 AND 4096),
  vector DOUBLE PRECISION[] NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(chunk_id,profile_hash,input_hash),
  CHECK(cardinality(vector)=dimensions)
);
CREATE TABLE literature_chunk_index_state (
  project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  profile_hash TEXT,
  profile JSONB,
  state TEXT NOT NULL DEFAULT 'pending',
  total INTEGER NOT NULL DEFAULT 0,
  indexed INTEGER NOT NULL DEFAULT 0,
  skipped INTEGER NOT NULL DEFAULT 0,
  error_code TEXT,
  lease_token TEXT,
  lease_until TIMESTAMPTZ,
  retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
