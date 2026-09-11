CREATE FUNCTION enqueue_literature_card_progress() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO research_progress_refresh_queue(project_id,reason)
 SELECT l.project_id,'literature-card-changed' FROM project_literature_links l
 JOIN projects p ON p.id=l.project_id WHERE l.document_id=COALESCE(NEW.document_id,OLD.document_id) AND p.status='active' AND p.mode<>'public-sandbox'
 ON CONFLICT(project_id) DO UPDATE SET reason=EXCLUDED.reason,requested_at=NOW(),retry_at=NOW();
 RETURN NULL;
END $$;
CREATE TRIGGER progress_card_insert AFTER INSERT ON literature_knowledge_cards FOR EACH ROW EXECUTE FUNCTION enqueue_literature_card_progress();
CREATE TRIGGER progress_card_update AFTER UPDATE ON literature_knowledge_cards FOR EACH ROW WHEN(OLD.card IS DISTINCT FROM NEW.card) EXECUTE FUNCTION enqueue_literature_card_progress();
CREATE TRIGGER progress_card_delete AFTER DELETE ON literature_knowledge_cards FOR EACH ROW EXECUTE FUNCTION enqueue_literature_card_progress();
CREATE TRIGGER progress_entry_review AFTER INSERT ON literature_experiment_reviews FOR EACH ROW EXECUTE FUNCTION enqueue_research_progress_refresh();
INSERT INTO research_progress_refresh_queue(project_id,reason)
SELECT id,'literature-entry-planning-enabled' FROM projects WHERE status='active' AND mode<>'public-sandbox'
ON CONFLICT(project_id) DO UPDATE SET reason=EXCLUDED.reason,requested_at=NOW(),retry_at=NOW();
