CREATE TABLE experiment_record_events (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 approval_id TEXT NOT NULL REFERENCES research_experiment_approvals(id) ON DELETE CASCADE,
 operation TEXT NOT NULL CHECK(operation IN ('withdraw','reinstate')),
 records JSONB NOT NULL,
 reason TEXT NOT NULL,
 request_id TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(project_id,request_id)
);
CREATE TABLE research_batch_analyses (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 approval_id TEXT NOT NULL REFERENCES research_experiment_approvals(id) ON DELETE CASCADE,
 input_hash TEXT NOT NULL,
 report JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(approval_id,input_hash)
);
CREATE TABLE research_batch_refresh_queue (
 approval_id TEXT PRIMARY KEY REFERENCES research_experiment_approvals(id) ON DELETE CASCADE,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 failures INTEGER NOT NULL DEFAULT 0
);
CREATE TRIGGER experiment_record_events_immutable BEFORE UPDATE OR DELETE ON experiment_record_events FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER batch_analyses_immutable BEFORE UPDATE OR DELETE ON research_batch_analyses FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE FUNCTION enqueue_batch_refresh() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE experiment_key TEXT;
BEGIN
 IF TG_TABLE_NAME='research_experiment_approvals' THEN
  INSERT INTO research_batch_refresh_queue(approval_id,project_id) VALUES(NEW.id,NEW.project_id)
  ON CONFLICT(approval_id) DO UPDATE SET requested_at=NOW(),retry_at=NOW();
 ELSIF TG_TABLE_NAME='experiment_record_events' THEN
  INSERT INTO research_batch_refresh_queue(approval_id,project_id) VALUES(NEW.approval_id,NEW.project_id)
  ON CONFLICT(approval_id) DO UPDATE SET requested_at=NOW(),retry_at=NOW();
 ELSE
  SELECT experiment_id INTO experiment_key FROM experiment_result_records WHERE id=NEW.result_id;
  INSERT INTO research_batch_refresh_queue(approval_id,project_id)
  SELECT a.id,a.project_id FROM research_experiment_approvals a WHERE a.project_id=NEW.project_id AND a.records->'experiments' @> jsonb_build_array(jsonb_build_object('experimentId',experiment_key))
  ON CONFLICT(approval_id) DO UPDATE SET requested_at=NOW(),retry_at=NOW();
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER batch_approval_refresh AFTER INSERT ON research_experiment_approvals FOR EACH ROW EXECUTE FUNCTION enqueue_batch_refresh();
CREATE TRIGGER batch_result_refresh AFTER INSERT ON experiment_result_revisions FOR EACH ROW EXECUTE FUNCTION enqueue_batch_refresh();
CREATE TRIGGER batch_record_refresh AFTER INSERT ON experiment_record_events FOR EACH ROW EXECUTE FUNCTION enqueue_batch_refresh();
CREATE TRIGGER progress_record_event AFTER INSERT ON experiment_record_events FOR EACH ROW EXECUTE FUNCTION enqueue_research_progress_refresh();
CREATE TRIGGER progress_batch_analysis AFTER INSERT ON research_batch_analyses FOR EACH ROW EXECUTE FUNCTION enqueue_research_progress_refresh();
INSERT INTO research_batch_refresh_queue(approval_id,project_id) SELECT id,project_id FROM research_experiment_approvals ON CONFLICT DO NOTHING;
