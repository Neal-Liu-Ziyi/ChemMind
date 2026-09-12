CREATE TABLE reaction_candidate_reviews (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 job_id TEXT NOT NULL REFERENCES research_chat_jobs(id) ON DELETE RESTRICT,
 candidate_id TEXT NOT NULL,
 request_id TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 candidate_hash TEXT NOT NULL,
 source_snapshot JSONB NOT NULL,
 reviewed_content JSONB NOT NULL,
 records JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(project_id,job_id,candidate_id),
 UNIQUE(project_id,request_id)
);
CREATE TRIGGER reaction_candidate_reviews_immutable BEFORE UPDATE OR DELETE ON reaction_candidate_reviews FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
