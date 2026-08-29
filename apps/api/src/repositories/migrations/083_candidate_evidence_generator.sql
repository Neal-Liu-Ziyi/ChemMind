ALTER TABLE agent_candidate_critical_generation_returns
  ADD COLUMN artifact_type TEXT NOT NULL DEFAULT 'task-plan',
  ADD COLUMN source_span_ids JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(source_span_ids) = 'array');

ALTER TABLE agent_candidate_critical_generation_returns
  ALTER COLUMN artifact_type DROP DEFAULT,
  ALTER COLUMN source_span_ids DROP DEFAULT;
