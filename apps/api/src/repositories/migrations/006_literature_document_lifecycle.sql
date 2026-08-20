ALTER TABLE literature_documents
  ADD COLUMN lifecycle_status TEXT NOT NULL DEFAULT 'active'
    CHECK (lifecycle_status IN ('active', 'archived')),
  ADD COLUMN archived_at TIMESTAMPTZ,
  ADD COLUMN archived_by TEXT;

CREATE INDEX literature_documents_project_lifecycle_idx
  ON literature_documents (project_id, lifecycle_status, uploaded_at DESC);
