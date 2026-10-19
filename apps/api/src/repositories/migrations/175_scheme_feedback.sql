-- Researcher-confirmed observations bound to planning drafts. These do not
-- create approved experiments or replace the formal measurement ledger.
CREATE TABLE research_scheme_feedback (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 root_id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision > 0),
 scheme_id TEXT NOT NULL REFERENCES research_schemes(id) ON DELETE CASCADE,
 binding JSONB NOT NULL,
 input JSONB NOT NULL,
 assessment JSONB NOT NULL,
 reason TEXT NOT NULL,
 fingerprint TEXT NOT NULL,
 request_key TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(project_id,root_id,revision), UNIQUE(project_id,request_key)
);
CREATE INDEX scheme_feedback_latest ON research_scheme_feedback(project_id,root_id,revision DESC);
CREATE TABLE research_scheme_feedback_shares (
 sequence BIGSERIAL UNIQUE,
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 target_project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 feedback_id TEXT NOT NULL REFERENCES research_scheme_feedback(id) ON DELETE CASCADE,
 action TEXT NOT NULL CHECK(action IN ('allow','revoke')),
 reason TEXT NOT NULL,
 request_key TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 CHECK(project_id <> target_project_id),
 UNIQUE(project_id,request_key)
);
CREATE INDEX scheme_feedback_shares_target ON research_scheme_feedback_shares(target_project_id,feedback_id,sequence DESC);
CREATE TRIGGER scheme_feedback_immutable BEFORE UPDATE OR DELETE ON research_scheme_feedback
 FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER scheme_feedback_shares_immutable BEFORE UPDATE OR DELETE ON research_scheme_feedback_shares
 FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
