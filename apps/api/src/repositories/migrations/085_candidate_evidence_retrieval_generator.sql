ALTER TABLE agent_candidate_regeneration_returns
  ADD COLUMN artifact_type TEXT NOT NULL DEFAULT 'finding';

ALTER TABLE agent_candidate_regeneration_returns
  ALTER COLUMN artifact_type DROP DEFAULT;
