ALTER TABLE agent_memory_manifests
  ADD COLUMN retrieval_selection JSONB,
  ADD COLUMN retrieval_selection_hash TEXT;

ALTER TABLE agent_memory_manifests
  ADD CONSTRAINT agent_memory_manifest_retrieval_selection_shape
  CHECK (retrieval_selection IS NULL OR jsonb_typeof(retrieval_selection) = 'object');

CREATE INDEX agent_memory_manifests_retrieval_mode_idx
  ON agent_memory_manifests ((retrieval_selection ->> 'mode'))
  WHERE retrieval_selection IS NOT NULL;
