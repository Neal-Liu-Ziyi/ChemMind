CREATE TABLE literature_acquisition_tasks (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  paper_key TEXT NOT NULL,
  candidate JSONB NOT NULL,
  source_job_id TEXT,
  state TEXT NOT NULL CHECK (state IN ('browser-queued','browser-running','manual-needed','importing','ready')),
  reason TEXT NOT NULL,
  document_id TEXT REFERENCES literature_documents(id) ON DELETE SET NULL,
  document_status TEXT,
  lease_token TEXT,
  lease_until TIMESTAMPTZ,
  retry_after TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  events JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(project_id,paper_key)
);
CREATE INDEX literature_acquisition_queue ON literature_acquisition_tasks(state,retry_after);
