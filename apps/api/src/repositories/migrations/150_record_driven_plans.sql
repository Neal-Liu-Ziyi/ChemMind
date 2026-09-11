ALTER TABLE research_proposal_reviews ALTER COLUMN job_id DROP NOT NULL;
ALTER TABLE research_proposal_reviews ADD COLUMN origin TEXT NOT NULL DEFAULT 'chat-proposal' CHECK(origin IN ('chat-proposal','record-selection'));
ALTER TABLE research_proposal_reviews ADD CONSTRAINT research_review_origin_binding CHECK((origin='chat-proposal' AND job_id IS NOT NULL) OR (origin='record-selection' AND job_id IS NULL));
CREATE FUNCTION refresh_plan_draft_progress() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE project_key TEXT;
BEGIN
 SELECT project_id INTO project_key FROM research_experiment_plans WHERE id=NEW.plan_id;
 INSERT INTO research_progress_refresh_queue(project_id,reason) VALUES(project_key,'experiment-draft-changed') ON CONFLICT(project_id) DO UPDATE SET reason=EXCLUDED.reason,requested_at=NOW(),retry_at=NOW();
 RETURN NULL;
END $$;
CREATE TRIGGER progress_experiment_draft AFTER INSERT ON research_experiment_plan_versions FOR EACH ROW EXECUTE FUNCTION refresh_plan_draft_progress();
INSERT INTO research_progress_refresh_queue(project_id,reason)
SELECT p.id,'record-driven-policy-updated' FROM projects p JOIN research_programs g ON g.id=p.program_id
WHERE p.status='active' AND g.status='active' AND p.mode<>'public-sandbox'
ON CONFLICT(project_id) DO UPDATE SET reason=EXCLUDED.reason,requested_at=NOW(),retry_at=NOW();
