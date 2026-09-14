CREATE TABLE literature_role_drafts (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 document_id TEXT NOT NULL REFERENCES literature_documents(id) ON DELETE CASCADE,
 request_id TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 input_hash TEXT NOT NULL,
 input JSONB NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('running','completed','failed','stale','cancelled')),
 cancel_requested BOOLEAN NOT NULL DEFAULT FALSE,
 output JSONB,
 model_output JSONB,
 receipt JSONB,
 error_message TEXT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 finished_at TIMESTAMPTZ,
 UNIQUE(project_id,request_id), UNIQUE(project_id,id)
);
CREATE INDEX literature_role_drafts_document ON literature_role_drafts(project_id,document_id,created_at DESC);
CREATE UNIQUE INDEX literature_role_drafts_one_running ON literature_role_drafts(project_id) WHERE state='running';
CREATE FUNCTION guard_literature_role_draft() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.state<>'running' OR ROW(NEW.id,NEW.project_id,NEW.document_id,NEW.request_id,NEW.request_hash,NEW.input_hash,NEW.input,NEW.created_at) IS DISTINCT FROM ROW(OLD.id,OLD.project_id,OLD.document_id,OLD.request_id,OLD.request_hash,OLD.input_hash,OLD.input,OLD.created_at) THEN RAISE EXCEPTION 'Role draft inputs and terminal history are immutable'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER literature_role_draft_guard BEFORE UPDATE ON literature_role_drafts FOR EACH ROW EXECUTE FUNCTION guard_literature_role_draft();
CREATE TRIGGER literature_role_draft_delete_guard BEFORE DELETE ON literature_role_drafts FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TABLE literature_role_reviews (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 draft_id TEXT NOT NULL,
 role_id TEXT NOT NULL,
 version INTEGER NOT NULL CHECK(version>0),
 decision TEXT NOT NULL CHECK(decision IN ('accepted','rejected')),
 classification JSONB NOT NULL,
 reason TEXT NOT NULL,
 request_id TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 researcher_confirmed BOOLEAN NOT NULL DEFAULT TRUE CHECK(researcher_confirmed),
 created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(project_id,draft_id) REFERENCES literature_role_drafts(project_id,id) ON DELETE CASCADE,
 UNIQUE(project_id,request_id), UNIQUE(draft_id,role_id,version)
);
CREATE TRIGGER literature_role_review_immutable BEFORE UPDATE OR DELETE ON literature_role_reviews FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
