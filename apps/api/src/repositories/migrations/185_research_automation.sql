CREATE TABLE research_automation_runs (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id),
 request_key TEXT NOT NULL,
 input_hash TEXT NOT NULL,
 brief JSONB NOT NULL,
 settings JSONB NOT NULL,
 stage TEXT NOT NULL DEFAULT 'reaction-types' CHECK(stage IN ('reaction-types','conditions','substrates')),
 status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','paused','awaiting-input','awaiting-results','completed','cancelled','failed')),
 revision INTEGER NOT NULL DEFAULT 1,
 steps JSONB NOT NULL DEFAULT '{}',
 checkpoint JSONB NOT NULL DEFAULT '{}',
 feedback JSONB NOT NULL DEFAULT '[]',
 gate JSONB,
 calls INTEGER NOT NULL DEFAULT 0,
 reserved_tokens INTEGER NOT NULL DEFAULT 0,
 lease_token TEXT, lease_until TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(project_id,request_key)
);
CREATE UNIQUE INDEX research_automation_one_active ON research_automation_runs(project_id)
 WHERE status NOT IN ('completed','cancelled');
CREATE TABLE research_automation_events (
 id BIGSERIAL PRIMARY KEY,
 run_id TEXT NOT NULL REFERENCES research_automation_runs(id) ON DELETE CASCADE,
 event TEXT NOT NULL, detail JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX research_automation_queue ON research_automation_runs(status,updated_at);
