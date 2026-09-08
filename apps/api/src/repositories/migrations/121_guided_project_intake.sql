CREATE TABLE research_project_intakes (
  project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  version INTEGER NOT NULL DEFAULT 0,
  mode TEXT NOT NULL CHECK (mode IN ('offered','guided','paused','started')),
  fields JSONB NOT NULL DEFAULT '{}',
  questions JSONB NOT NULL DEFAULT '[]',
  brief_version INTEGER,
  sync_notice TEXT,
  last_job_sequence BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE research_project_intake_versions (
  id BIGSERIAL PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  mode TEXT NOT NULL,
  fields JSONB NOT NULL,
  questions JSONB NOT NULL,
  brief_version INTEGER,
  reason TEXT NOT NULL,
  source_job_id TEXT REFERENCES research_chat_jobs(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(project_id,version)
);
ALTER TABLE research_chat_jobs ADD COLUMN chat_purpose TEXT NOT NULL DEFAULT 'auto'
  CHECK (chat_purpose IN ('auto','question','intake','research'));
