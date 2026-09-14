-- Links are append-only, but adding one can change a research decision without
-- changing either the hypothesis version or the set of evidence record IDs.
CREATE TRIGGER progress_hypothesis_relation_refresh
AFTER INSERT ON hypothesis_evidence_links
FOR EACH ROW EXECUTE FUNCTION enqueue_research_progress_refresh();

INSERT INTO research_progress_refresh_queue(project_id,reason)
SELECT DISTINCT h.project_id,'hypothesis-relations-enabled'
FROM hypotheses h JOIN projects p ON p.id=h.project_id
WHERE p.status='active' AND p.mode<>'public-sandbox'
ON CONFLICT(project_id) DO UPDATE
SET reason=EXCLUDED.reason,requested_at=NOW(),retry_at=NOW();
