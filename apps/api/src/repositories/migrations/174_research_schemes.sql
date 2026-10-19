-- Versioned planning drafts. These records never approve or execute experiments.
CREATE TABLE research_schemes (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 exploration_id TEXT NOT NULL REFERENCES substrate_explorations(id) ON DELETE CASCADE,
 origin_job_id TEXT NOT NULL REFERENCES research_chat_jobs(id) ON DELETE CASCADE,
 request_key TEXT NOT NULL,
 version INTEGER NOT NULL,
 parent_id TEXT REFERENCES research_schemes(id),
 target_key TEXT NOT NULL,
 request JSONB NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('queued','running','paused','awaiting-budget','completed','failed','superseded')),
 stage TEXT NOT NULL DEFAULT 'waiting-substrates',
 input_snapshot JSONB,
 checkpoint JSONB NOT NULL DEFAULT '{}',
 result JSONB NOT NULL DEFAULT '{}',
 attempts INTEGER NOT NULL DEFAULT 0,
 lease_token TEXT,
 lease_until TIMESTAMPTZ,
 error TEXT,
 max_calls INTEGER NOT NULL DEFAULT 16,
 max_tokens INTEGER NOT NULL DEFAULT 160000,
 used_calls INTEGER NOT NULL DEFAULT 0,
 used_tokens INTEGER NOT NULL DEFAULT 0,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(project_id,request_key), UNIQUE(project_id,version)
);
CREATE INDEX research_scheme_queue ON research_schemes(status,updated_at);
CREATE INDEX research_scheme_experience ON research_schemes(project_id,target_key,version DESC);
