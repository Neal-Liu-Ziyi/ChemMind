ALTER TABLE research_progress_versions ADD COLUMN automation JSONB NOT NULL DEFAULT '{}';
CREATE TABLE research_progress_refresh_queue (
  project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  failures INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE FUNCTION enqueue_research_progress_refresh() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target TEXT;
BEGIN
  IF TG_TABLE_NAME='projects' THEN target := NEW.id;
  ELSIF TG_OP='DELETE' THEN target := OLD.project_id; ELSE target := NEW.project_id; END IF;
  IF EXISTS (SELECT 1 FROM projects WHERE id=target) THEN
    INSERT INTO research_progress_refresh_queue(project_id,reason) VALUES(target,TG_TABLE_NAME)
    ON CONFLICT(project_id) DO UPDATE SET reason=EXCLUDED.reason,requested_at=NOW(),retry_at=NOW();
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER progress_project_refresh AFTER INSERT OR UPDATE OF status ON projects FOR EACH ROW EXECUTE FUNCTION enqueue_research_progress_refresh();
CREATE TRIGGER progress_intake_refresh AFTER INSERT OR UPDATE ON research_project_intakes FOR EACH ROW EXECUTE FUNCTION enqueue_research_progress_refresh();
CREATE TRIGGER progress_brief_refresh AFTER INSERT OR UPDATE ON research_briefs FOR EACH ROW EXECUTE FUNCTION enqueue_research_progress_refresh();
CREATE TRIGGER progress_evidence_refresh AFTER INSERT OR UPDATE OR DELETE ON evidence_records FOR EACH ROW EXECUTE FUNCTION enqueue_research_progress_refresh();
CREATE TRIGGER progress_hypothesis_refresh AFTER INSERT OR UPDATE OR DELETE ON hypotheses FOR EACH ROW EXECUTE FUNCTION enqueue_research_progress_refresh();
CREATE TRIGGER progress_result_refresh AFTER INSERT ON experiment_result_records FOR EACH ROW EXECUTE FUNCTION enqueue_research_progress_refresh();
CREATE TRIGGER progress_chat_refresh AFTER INSERT OR UPDATE ON research_chat_jobs FOR EACH ROW WHEN (NEW.state='completed') EXECUTE FUNCTION enqueue_research_progress_refresh();
CREATE TRIGGER progress_literature_refresh AFTER INSERT OR UPDATE OR DELETE ON project_literature_links FOR EACH ROW EXECUTE FUNCTION enqueue_research_progress_refresh();
CREATE FUNCTION enqueue_document_progress_refresh() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO research_progress_refresh_queue(project_id,reason)
  SELECT project_id,'document-lifecycle' FROM project_literature_links WHERE document_id=NEW.id
  ON CONFLICT(project_id) DO UPDATE SET reason=EXCLUDED.reason,requested_at=NOW(),retry_at=NOW();
  RETURN NULL;
END $$;
CREATE TRIGGER progress_document_refresh AFTER UPDATE OF lifecycle_status ON literature_documents FOR EACH ROW
WHEN (OLD.lifecycle_status IS DISTINCT FROM NEW.lifecycle_status) EXECUTE FUNCTION enqueue_document_progress_refresh();
INSERT INTO research_progress_refresh_queue(project_id,reason)
SELECT id,'initial-refresh' FROM projects WHERE status='active' AND mode<>'public-sandbox';
