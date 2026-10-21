-- Automatic project-scoped proposals; never change goals or approve experiments.
CREATE TABLE research_direction_queue (
 project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
 session_id TEXT REFERENCES research_chat_sessions(id) ON DELETE SET NULL,
 language TEXT NOT NULL DEFAULT 'zh' CHECK(language IN ('zh','en')),
 revision INTEGER NOT NULL DEFAULT 1,
 pending BOOLEAN NOT NULL DEFAULT FALSE,
 reason TEXT NOT NULL DEFAULT 'project-update',
 failures INTEGER NOT NULL DEFAULT 0,
 due_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 lease_token TEXT,
 lease_until TIMESTAMPTZ,
 last_hash TEXT,
 last_scanned_at TIMESTAMPTZ,
 error TEXT,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE research_direction_runs (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 input_hash TEXT NOT NULL,
 input JSONB NOT NULL,
 reason TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('running','completed','failed','superseded')),
 checkpoint JSONB NOT NULL DEFAULT '{}',
 result JSONB NOT NULL DEFAULT '{}',
 decisions JSONB NOT NULL DEFAULT '{}',
 used_calls INTEGER NOT NULL DEFAULT 0,
 error TEXT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(project_id,input_hash)
);
CREATE INDEX research_direction_history ON research_direction_runs(project_id,created_at DESC);
CREATE TABLE research_direction_origins (
 project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
 parent_project_id TEXT NOT NULL REFERENCES projects(id),
 run_id TEXT NOT NULL REFERENCES research_direction_runs(id),
 branch_id TEXT NOT NULL,
 proposal JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(run_id,branch_id)
);
CREATE FUNCTION enqueue_research_direction_refresh() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target TEXT;
BEGIN
 target=COALESCE(NEW.project_id,OLD.project_id);
 INSERT INTO research_direction_queue(project_id,pending,reason,due_at)
 SELECT p.id,TRUE,TG_TABLE_NAME,NOW()+INTERVAL '20 seconds'
 FROM projects p JOIN research_programs g ON g.id=p.program_id
 WHERE p.id=target AND p.status='active' AND g.status='active' AND p.mode<>'public-sandbox'
 ON CONFLICT(project_id) DO UPDATE SET pending=TRUE,revision=research_direction_queue.revision+1,
 reason=EXCLUDED.reason,due_at=GREATEST(NOW()+INTERVAL '20 seconds',research_direction_queue.last_scanned_at+INTERVAL '15 minutes'),updated_at=NOW();
 RETURN COALESCE(NEW,OLD);
END $$;
-- Reuse the existing record/literature/result/cycle event fan-in.
CREATE TRIGGER direction_progress_event AFTER INSERT OR UPDATE ON research_progress_refresh_queue
 FOR EACH ROW EXECUTE FUNCTION enqueue_research_direction_refresh();
CREATE TRIGGER direction_scheme_event AFTER INSERT OR UPDATE OF status ON research_schemes
 FOR EACH ROW WHEN(NEW.status='completed') EXECUTE FUNCTION enqueue_research_direction_refresh();
CREATE TRIGGER direction_feedback_event AFTER INSERT ON research_scheme_feedback
 FOR EACH ROW EXECUTE FUNCTION enqueue_research_direction_refresh();
CREATE TRIGGER direction_memory_event AFTER INSERT ON research_project_memory_versions
 FOR EACH ROW EXECUTE FUNCTION enqueue_research_direction_refresh();
CREATE TRIGGER direction_project_goal_event AFTER UPDATE OF objective,constraints,safety_constraints,stop_conditions,budget_notes ON projects
 FOR EACH ROW WHEN(OLD.objective IS DISTINCT FROM NEW.objective OR OLD.constraints IS DISTINCT FROM NEW.constraints OR OLD.safety_constraints IS DISTINCT FROM NEW.safety_constraints OR OLD.stop_conditions IS DISTINCT FROM NEW.stop_conditions OR OLD.budget_notes IS DISTINCT FROM NEW.budget_notes)
 EXECUTE FUNCTION enqueue_research_progress_refresh();
CREATE TRIGGER direction_document_parsed_event AFTER UPDATE OF status,sha256 ON literature_documents
 FOR EACH ROW WHEN(OLD.status IS DISTINCT FROM NEW.status OR OLD.sha256 IS DISTINCT FROM NEW.sha256)
 EXECUTE FUNCTION enqueue_document_progress_refresh();
INSERT INTO research_direction_queue(project_id,pending,reason,due_at)
 SELECT p.id,TRUE,'initial-review',NOW()+INTERVAL '30 seconds'
 FROM projects p JOIN research_programs g ON g.id=p.program_id
 WHERE p.status='active' AND g.status='active' AND p.mode<>'public-sandbox';
