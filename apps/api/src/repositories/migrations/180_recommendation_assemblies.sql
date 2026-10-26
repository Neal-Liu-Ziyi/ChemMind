CREATE TABLE recommendation_assemblies (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 anchor_id TEXT NOT NULL REFERENCES research_chat_jobs(id) ON DELETE CASCADE,
 scope TEXT NOT NULL CHECK (scope IN ('conversation','project')),
 request_key TEXT NOT NULL,
 selection_hash TEXT NOT NULL,
 snapshot JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(project_id,request_key)
);
CREATE INDEX recommendation_assemblies_anchor ON recommendation_assemblies(project_id,anchor_id,created_at DESC);
