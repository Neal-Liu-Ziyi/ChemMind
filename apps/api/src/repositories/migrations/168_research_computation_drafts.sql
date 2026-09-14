CREATE TABLE research_computation_drafts (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 request_id TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 plan_version INTEGER NOT NULL,
 context_hash TEXT NOT NULL,
 input JSONB NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('running','completed','needs-input','failed')),
 suggestion JSONB,
 receipt JSONB,
 error_code TEXT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 finished_at TIMESTAMPTZ,
 UNIQUE(project_id,request_id)
);
CREATE INDEX research_computation_drafts_project ON research_computation_drafts(project_id,created_at DESC);
CREATE FUNCTION guard_computation_draft_immutable() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
 IF ROW(NEW.id,NEW.project_id,NEW.request_id,NEW.request_hash,NEW.plan_version,NEW.context_hash,NEW.input,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.project_id,OLD.request_id,OLD.request_hash,OLD.plan_version,OLD.context_hash,OLD.input,OLD.created_at)
  OR (OLD.state<>'running' AND NEW IS DISTINCT FROM OLD) THEN
  RAISE EXCEPTION 'Computation draft snapshots and completed records are immutable';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER computation_draft_immutable BEFORE UPDATE ON research_computation_drafts
 FOR EACH ROW EXECUTE FUNCTION guard_computation_draft_immutable();
