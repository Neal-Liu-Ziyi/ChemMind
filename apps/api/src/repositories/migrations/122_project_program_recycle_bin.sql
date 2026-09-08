ALTER TABLE projects ADD COLUMN deleted_at TIMESTAMPTZ,
  ADD COLUMN deletion_batch_id TEXT,
  ADD COLUMN pre_delete_state JSONB;
ALTER TABLE research_programs ADD COLUMN deleted_at TIMESTAMPTZ,
  ADD COLUMN deletion_batch_id TEXT,
  ADD COLUMN pre_delete_state JSONB;
CREATE INDEX projects_recycle_bin_idx ON projects(deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX programs_recycle_bin_idx ON research_programs(deleted_at) WHERE deleted_at IS NOT NULL;
