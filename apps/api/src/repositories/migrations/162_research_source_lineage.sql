CREATE FUNCTION enqueue_source_lineage_progress() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE document_key TEXT;
BEGIN
  IF TG_TABLE_NAME='literature_chunk_sets' THEN
    SELECT document_id INTO document_key FROM literature_extractions WHERE id=NEW.extraction_id;
  ELSE document_key := NEW.document_id;
  END IF;
  INSERT INTO research_progress_refresh_queue(project_id,reason)
  SELECT DISTINCT l.project_id,'source-lineage-changed' FROM project_literature_links l
  JOIN projects p ON p.id=l.project_id WHERE l.document_id=document_key AND p.status='active' AND p.mode<>'public-sandbox'
  ON CONFLICT(project_id) DO UPDATE SET reason=EXCLUDED.reason,requested_at=NOW(),retry_at=NOW();
  RETURN NULL;
END $$;
CREATE TRIGGER progress_source_chunk_version AFTER INSERT ON literature_chunk_sets
FOR EACH ROW EXECUTE FUNCTION enqueue_source_lineage_progress();
CREATE TRIGGER progress_source_native_page AFTER INSERT ON literature_pages
FOR EACH ROW EXECUTE FUNCTION enqueue_source_lineage_progress();
CREATE TRIGGER progress_source_ocr_decision AFTER INSERT ON literature_ocr_source_decisions
FOR EACH ROW EXECUTE FUNCTION enqueue_source_lineage_progress();

CREATE FUNCTION enqueue_ocr_deployment_progress() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO research_progress_refresh_queue(project_id,reason)
  SELECT DISTINCT l.project_id,'ocr-source-availability-changed' FROM project_literature_links l
  JOIN projects p ON p.id=l.project_id WHERE p.status='active' AND p.mode<>'public-sandbox'
  ON CONFLICT(project_id) DO UPDATE SET reason=EXCLUDED.reason,requested_at=NOW(),retry_at=NOW();
  RETURN NULL;
END $$;
CREATE TRIGGER progress_ocr_deployment AFTER INSERT ON literature_ocr_deployment_decisions
FOR EACH ROW EXECUTE FUNCTION enqueue_ocr_deployment_progress();

INSERT INTO research_progress_refresh_queue(project_id,reason)
SELECT DISTINCT e.project_id,'formal-source-lineage-enabled' FROM evidence_records e
JOIN projects p ON p.id=e.project_id WHERE p.status='active' AND p.mode<>'public-sandbox'
ON CONFLICT(project_id) DO UPDATE SET reason=EXCLUDED.reason,requested_at=NOW(),retry_at=NOW();
