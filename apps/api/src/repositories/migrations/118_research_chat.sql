CREATE TABLE research_chat_files (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  media_type TEXT NOT NULL,
  byte_size BIGINT NOT NULL CHECK (byte_size > 0),
  content_hash TEXT NOT NULL,
  storage_path TEXT,
  preview_path TEXT,
  document_id TEXT REFERENCES literature_documents(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('literature', 'image', 'data')),
  status TEXT NOT NULL DEFAULT 'ready',
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(project_id, content_hash)
);

CREATE TABLE research_chat_jobs (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  request_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  message TEXT NOT NULL,
  attachment_ids JSONB NOT NULL DEFAULT '[]',
  language TEXT NOT NULL DEFAULT 'auto',
  online_allowed BOOLEAN NOT NULL DEFAULT TRUE,
  state TEXT NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','running','completed','failed','cancelled')),
  phase TEXT NOT NULL DEFAULT 'queued',
  progress JSONB NOT NULL DEFAULT '{}',
  result JSONB,
  error_message TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  lease_token TEXT,
  lease_until TIMESTAMPTZ,
  cancel_requested BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(project_id, request_key)
);
CREATE INDEX research_chat_jobs_queue_idx ON research_chat_jobs(state, sequence);
CREATE INDEX research_chat_jobs_project_idx ON research_chat_jobs(project_id, sequence);
CREATE INDEX research_chat_files_project_idx ON research_chat_files(project_id, created_at);
