ALTER TABLE projects
  ADD COLUMN status TEXT NOT NULL DEFAULT 'active'
  CHECK (status IN ('active', 'archived'));

ALTER TABLE projects
  ADD COLUMN archived_at TIMESTAMPTZ,
  ADD COLUMN archived_by TEXT;

CREATE INDEX projects_status_updated_idx
  ON projects (status, updated_at DESC);
