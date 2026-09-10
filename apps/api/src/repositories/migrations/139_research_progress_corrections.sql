-- Re-evaluate existing projects with the policy that respects saved corrections.
INSERT INTO research_progress_refresh_queue(project_id,reason)
SELECT id,'correction-aware-policy' FROM projects WHERE status='active' AND mode<>'public-sandbox'
ON CONFLICT(project_id) DO UPDATE SET reason=EXCLUDED.reason,retry_at=NOW();
