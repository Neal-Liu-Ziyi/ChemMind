CREATE TABLE research_recovery_verifications (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 snapshot_hash TEXT NOT NULL,
 snapshot JSONB NOT NULL,
 verifier JSONB NOT NULL,
 request_id TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(project_id,request_id),UNIQUE(project_id,id)
);
CREATE TABLE research_acceptance_reviews (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 verification_id TEXT NOT NULL,
 snapshot_hash TEXT NOT NULL,
 decision TEXT NOT NULL CHECK(decision IN ('accepted','changes-required')),
 reason TEXT NOT NULL,
 baseline JSONB NOT NULL,
 request_id TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(project_id,request_id),
 FOREIGN KEY(project_id,verification_id) REFERENCES research_recovery_verifications(project_id,id)
);
CREATE INDEX research_recovery_snapshot ON research_recovery_verifications(project_id,snapshot_hash,created_at DESC);
CREATE INDEX research_acceptance_snapshot ON research_acceptance_reviews(project_id,snapshot_hash,created_at DESC);
CREATE TRIGGER research_recovery_immutable BEFORE UPDATE OR DELETE ON research_recovery_verifications FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER research_acceptance_review_immutable BEFORE UPDATE OR DELETE ON research_acceptance_reviews FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
