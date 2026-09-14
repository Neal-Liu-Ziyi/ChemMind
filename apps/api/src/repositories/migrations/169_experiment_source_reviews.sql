ALTER TABLE research_experiment_approvals ADD CONSTRAINT experiment_approval_project_version UNIQUE(project_id,version_id);
CREATE TABLE research_experiment_source_reviews (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 version_id TEXT NOT NULL,
 context_hash TEXT NOT NULL,
 source_context JSONB NOT NULL,
 reason TEXT NOT NULL,
 request_id TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(project_id,request_id), UNIQUE(version_id),
 FOREIGN KEY(project_id,version_id) REFERENCES research_experiment_approvals(project_id,version_id) ON DELETE CASCADE
);
CREATE TRIGGER experiment_source_review_immutable BEFORE UPDATE OR DELETE ON research_experiment_source_reviews FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER progress_experiment_source_review AFTER INSERT ON research_experiment_source_reviews FOR EACH ROW EXECUTE FUNCTION enqueue_research_progress_refresh();
