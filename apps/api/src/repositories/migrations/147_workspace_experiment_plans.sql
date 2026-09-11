CREATE TABLE research_experiment_plans (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 review_id TEXT NOT NULL UNIQUE REFERENCES research_proposal_reviews(id) ON DELETE CASCADE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE research_experiment_plan_versions (
 id TEXT PRIMARY KEY,
 plan_id TEXT NOT NULL REFERENCES research_experiment_plans(id) ON DELETE CASCADE,
 version INTEGER NOT NULL CHECK(version>0),
 input JSONB NOT NULL,
 input_hash TEXT NOT NULL,
 source_context JSONB NOT NULL,
 readiness JSONB NOT NULL,
 actor TEXT NOT NULL CHECK(actor IN ('automation','researcher')),
 reason TEXT NOT NULL,
 request_id TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(plan_id,version),
 UNIQUE(plan_id,request_id)
);
CREATE TABLE research_experiment_approvals (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 plan_id TEXT NOT NULL REFERENCES research_experiment_plans(id) ON DELETE CASCADE,
 version_id TEXT NOT NULL UNIQUE REFERENCES research_experiment_plan_versions(id) ON DELETE CASCADE,
 proposal JSONB NOT NULL,
 records JSONB NOT NULL,
 reason TEXT NOT NULL,
 request_id TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(project_id,request_id)
);
CREATE TRIGGER research_experiment_plans_immutable BEFORE UPDATE OR DELETE ON research_experiment_plans FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER research_experiment_versions_immutable BEFORE UPDATE OR DELETE ON research_experiment_plan_versions FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER research_experiment_approvals_immutable BEFORE UPDATE OR DELETE ON research_experiment_approvals FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER progress_experiment_approval AFTER INSERT ON research_experiment_approvals FOR EACH ROW EXECUTE FUNCTION enqueue_research_progress_refresh();
INSERT INTO research_progress_refresh_queue(project_id,reason)
SELECT id,'experiment-plan-policy' FROM projects WHERE status='active' AND mode<>'public-sandbox'
ON CONFLICT(project_id) DO UPDATE SET reason=EXCLUDED.reason,requested_at=NOW(),retry_at=NOW();
