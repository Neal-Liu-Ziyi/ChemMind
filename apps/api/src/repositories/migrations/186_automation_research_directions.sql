-- A finished continuous workflow can inform an evidence-grounded new project.
CREATE FUNCTION enqueue_automation_direction_review() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status='completed' AND OLD.status IS DISTINCT FROM NEW.status THEN
  INSERT INTO research_direction_queue(project_id,pending,reason,language,due_at)
  VALUES(NEW.project_id,TRUE,'continuous-research-completed',NEW.settings->>'language',NOW()+INTERVAL '10 seconds')
  ON CONFLICT(project_id) DO UPDATE SET pending=TRUE,revision=research_direction_queue.revision+1,
   reason=EXCLUDED.reason,language=EXCLUDED.language,due_at=EXCLUDED.due_at,updated_at=NOW();
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER automation_direction_completion AFTER UPDATE OF status ON research_automation_runs
 FOR EACH ROW EXECUTE FUNCTION enqueue_automation_direction_review();
