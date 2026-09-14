CREATE TABLE literature_role_entry_reviews (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 draft_id TEXT NOT NULL,
 role_id TEXT NOT NULL,
 version INTEGER NOT NULL CHECK(version>0),
 binding JSONB,
 reason TEXT NOT NULL,
 researcher_confirmed BOOLEAN NOT NULL CHECK(researcher_confirmed),
 request_id TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(project_id,draft_id) REFERENCES literature_role_drafts(project_id,id) ON DELETE CASCADE,
 UNIQUE(project_id,request_id),
 UNIQUE(project_id,draft_id,role_id,version)
);
CREATE TRIGGER literature_role_entry_review_immutable BEFORE UPDATE OR DELETE ON literature_role_entry_reviews FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
