CREATE TABLE research_chat_sessions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  includes_legacy BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(project_id,id)
);
INSERT INTO research_chat_sessions(id,project_id,title,includes_legacy)
  SELECT 'RCS-'||id,id,'',TRUE FROM projects;
ALTER TABLE research_chat_jobs ADD COLUMN session_id TEXT;
UPDATE research_chat_jobs SET session_id='RCS-'||project_id;
ALTER TABLE research_chat_jobs ALTER COLUMN session_id SET NOT NULL;
ALTER TABLE research_chat_jobs ADD CONSTRAINT research_chat_jobs_session_fkey FOREIGN KEY(project_id,session_id)
  REFERENCES research_chat_sessions(project_id,id) ON DELETE CASCADE;
CREATE INDEX research_chat_sessions_project_idx ON research_chat_sessions(project_id,created_at DESC);
CREATE INDEX research_chat_jobs_session_idx ON research_chat_jobs(project_id,session_id,sequence);
