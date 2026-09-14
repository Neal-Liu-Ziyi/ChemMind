CREATE TABLE research_experiment_suggestions (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 plan_id TEXT NOT NULL REFERENCES research_experiment_plans(id) ON DELETE CASCADE,
 version_id TEXT NOT NULL REFERENCES research_experiment_plan_versions(id) ON DELETE CASCADE,
 request_id TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 context_hash TEXT NOT NULL,
 state TEXT NOT NULL CHECK (state IN ('running','completed','failed')),
 suggestion JSONB,
 usage JSONB,
 error_code TEXT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 finished_at TIMESTAMPTZ,
 UNIQUE(project_id,request_id)
);
CREATE INDEX research_experiment_suggestions_plan_created ON research_experiment_suggestions(plan_id,created_at DESC);
