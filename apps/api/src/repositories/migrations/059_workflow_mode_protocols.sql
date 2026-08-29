ALTER TABLE workflow_protocols
  ADD COLUMN workflow_stages JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(workflow_stages) = 'array'),
  ADD COLUMN required_artifact_types JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(required_artifact_types) = 'array'),
  ADD COLUMN completion_criteria JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(completion_criteria) = 'array');
