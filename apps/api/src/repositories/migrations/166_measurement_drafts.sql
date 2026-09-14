CREATE TABLE measurement_input_drafts (
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 draft_key TEXT NOT NULL,
 version INTEGER NOT NULL CHECK(version>0),
 data JSONB,
 request_id TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(project_id,draft_key)
);
