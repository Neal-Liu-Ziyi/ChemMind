ALTER TABLE research_action_runs DROP CONSTRAINT research_action_runs_kind_check;
ALTER TABLE research_action_runs ADD CONSTRAINT research_action_runs_kind_check CHECK(kind IN ('measurement-check','analyze-data','read-source'));
INSERT INTO research_progress_refresh_queue(project_id,reason)
SELECT p.id,'research-source-actions-enabled' FROM projects p JOIN research_programs g ON g.id=p.program_id
WHERE p.status='active' AND g.status='active' AND p.mode<>'public-sandbox'
ON CONFLICT(project_id) DO UPDATE SET reason=EXCLUDED.reason,requested_at=NOW(),retry_at=NOW();
