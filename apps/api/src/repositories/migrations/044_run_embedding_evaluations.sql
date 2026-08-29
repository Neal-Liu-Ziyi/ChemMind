ALTER TABLE agent_embedding_profile_evaluations
  ADD COLUMN run_id TEXT REFERENCES agent_runs(id) ON DELETE SET NULL,
  ADD COLUMN project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  ADD COLUMN program_id TEXT,
  ADD COLUMN agent_id TEXT,
  ADD COLUMN role_id TEXT,
  ADD COLUMN information_cutoff TIMESTAMPTZ,
  ADD COLUMN evaluation_kind TEXT NOT NULL DEFAULT 'profile-fixture' CHECK (evaluation_kind IN ('profile-fixture', 'run-memory')),
  ADD COLUMN query_hash TEXT,
  ADD COLUMN candidate_ids JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(candidate_ids) = 'array'),
  ADD COLUMN expected_memory_ids JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(expected_memory_ids) = 'array'),
  ADD COLUMN input_hashes JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(input_hashes) = 'object'),
  ADD COLUMN model_digest TEXT;

CREATE INDEX agent_embedding_profile_evaluations_run_idx
  ON agent_embedding_profile_evaluations (run_id, sequence DESC);
