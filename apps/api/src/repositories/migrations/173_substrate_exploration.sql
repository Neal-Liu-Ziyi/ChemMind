CREATE TABLE substrate_explorations (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 origin_job_id TEXT NOT NULL REFERENCES research_chat_jobs(id) ON DELETE CASCADE,
 request_key TEXT NOT NULL,
 version INTEGER NOT NULL,
 parent_id TEXT REFERENCES substrate_explorations(id),
 contract JSONB NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('active','paused','completed','superseded','awaiting-budget')),
 max_calls INTEGER NOT NULL DEFAULT 50,
 max_tokens INTEGER NOT NULL DEFAULT 200000,
 used_calls INTEGER NOT NULL DEFAULT 0,
 used_tokens INTEGER NOT NULL DEFAULT 0,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(project_id,version), UNIQUE(project_id,request_key)
);
CREATE TABLE substrate_exploration_tasks (
 id TEXT PRIMARY KEY,
 run_id TEXT NOT NULL REFERENCES substrate_explorations(id) ON DELETE CASCADE,
 category JSONB NOT NULL,
 input_hash TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('queued','running','completed','insufficient','failed')) DEFAULT 'queued',
 round INTEGER NOT NULL DEFAULT 0,
 attempts INTEGER NOT NULL DEFAULT 0,
 checkpoint JSONB NOT NULL DEFAULT '{}',
 result JSONB NOT NULL DEFAULT '{}',
 error TEXT,
 lease_token TEXT,
 lease_until TIMESTAMPTZ,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX substrate_task_category ON substrate_exploration_tasks(run_id,(category->>'id'));
CREATE TABLE substrate_candidates (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 identity_key TEXT NOT NULL,
 molecule JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(project_id,identity_key)
);
CREATE TABLE substrate_candidate_observations (
 task_id TEXT NOT NULL REFERENCES substrate_exploration_tasks(id) ON DELETE CASCADE,
 candidate_id TEXT NOT NULL REFERENCES substrate_candidates(id) ON DELETE CASCADE,
 observation JSONB NOT NULL,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(task_id,candidate_id)
);
CREATE INDEX substrate_task_queue ON substrate_exploration_tasks(state,updated_at);
CREATE INDEX substrate_project_history ON substrate_explorations(project_id,version DESC);
ALTER TABLE research_chat_jobs ADD COLUMN selected_substrate_id TEXT REFERENCES substrate_candidates(id) ON DELETE SET NULL;
