CREATE TABLE recommendation_context_bindings (
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 branch_record_id TEXT NOT NULL,
 target_record_id TEXT NOT NULL,
 anchor_id TEXT NOT NULL REFERENCES research_chat_jobs(id) ON DELETE CASCADE,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(project_id,branch_record_id)
);
