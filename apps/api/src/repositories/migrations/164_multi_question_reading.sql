-- Re-evaluate next-action proposals with all selected questions and retained
-- completion chains. Immutable action inputs/results remain unchanged.
INSERT INTO research_progress_refresh_queue(project_id,reason)
SELECT id,'multi-question-reading-enabled' FROM projects
WHERE status='active' AND mode<>'public-sandbox'
ON CONFLICT(project_id) DO UPDATE SET reason=EXCLUDED.reason,requested_at=NOW(),retry_at=NOW();
