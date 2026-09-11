ALTER TABLE hypotheses ALTER COLUMN confidence DROP NOT NULL;
ALTER TABLE hypothesis_versions ALTER COLUMN confidence DROP NOT NULL;
ALTER TABLE evidence_records ALTER COLUMN confidence DROP NOT NULL;
ALTER TABLE hypothesis_evidence_links DROP CONSTRAINT hypothesis_evidence_links_relationship_check;
ALTER TABLE hypothesis_evidence_links ADD CONSTRAINT hypothesis_evidence_links_relationship_check CHECK(relationship IN ('supporting','opposing','context'));

CREATE TABLE research_proposal_reviews (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 job_id TEXT NOT NULL REFERENCES research_chat_jobs(id) ON DELETE RESTRICT,
 proposal_id TEXT NOT NULL,
 request_id TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 source_snapshot JSONB NOT NULL,
 reviewed_content JSONB NOT NULL,
 records JSONB NOT NULL,
 reason TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(project_id,proposal_id),
 UNIQUE(project_id,request_id)
);
CREATE TRIGGER research_proposal_reviews_immutable BEFORE UPDATE OR DELETE ON research_proposal_reviews FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
