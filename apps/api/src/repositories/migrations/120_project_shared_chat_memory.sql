CREATE TABLE research_project_memory_versions (
  id TEXT PRIMARY KEY,
  memory_id TEXT NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK (version > 0),
  category TEXT NOT NULL CHECK (category IN ('goal','constraint','experiment','failure','question','decision')),
  evidence_type TEXT NOT NULL CHECK (evidence_type IN ('user-reported','user-confirmed','literature','hypothesis','simulated')),
  status TEXT NOT NULL CHECK (status IN ('active','resolved','retracted')),
  content TEXT NOT NULL,
  source_refs JSONB NOT NULL,
  source_job_id TEXT REFERENCES research_chat_jobs(id) ON DELETE SET NULL,
  previous_version_id TEXT,
  reuse_summary JSONB,
  created_by TEXT NOT NULL CHECK (created_by IN ('model','researcher')),
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(project_id,memory_id,version),
  UNIQUE(project_id,id),
  FOREIGN KEY(project_id,previous_version_id) REFERENCES research_project_memory_versions(project_id,id)
);
CREATE INDEX research_project_memory_latest_idx ON research_project_memory_versions(project_id,memory_id,version DESC);
CREATE INDEX research_project_memory_job_idx ON research_project_memory_versions(source_job_id);

CREATE TABLE research_program_chat_experiences (
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES research_programs(id) ON DELETE CASCADE,
  origin_project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  memory_version_id TEXT NOT NULL UNIQUE REFERENCES research_project_memory_versions(id) ON DELETE CASCADE,
  summary TEXT NOT NULL,
  applicability JSONB NOT NULL,
  non_applicability JSONB NOT NULL,
  counterexamples JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX research_program_chat_experiences_program_idx ON research_program_chat_experiences(program_id);
ALTER TABLE research_chat_files ADD COLUMN search_text TEXT NOT NULL DEFAULT '';
CREATE INDEX research_chat_history_text_idx ON research_chat_jobs USING GIN
  (to_tsvector('simple', message || ' ' || COALESCE(result->>'answer','')));
