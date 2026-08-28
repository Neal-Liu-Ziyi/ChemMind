ALTER TABLE agent_embedding_profile_evaluations
  ADD CONSTRAINT agent_embedding_profile_evaluations_identity_unique
  UNIQUE (id, profile_id, profile_version);

CREATE TABLE agent_embedding_profile_approvals (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  evaluation_id TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected')),
  profile_content_hash TEXT NOT NULL,
  evaluation_hash TEXT NOT NULL,
  model_digest TEXT NOT NULL,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed = TRUE),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, profile_version)
    REFERENCES agent_embedding_profiles(id, version),
  FOREIGN KEY (evaluation_id, profile_id, profile_version)
    REFERENCES agent_embedding_profile_evaluations(id, profile_id, profile_version),
  UNIQUE (profile_id, profile_version)
);

CREATE TRIGGER agent_embedding_profile_approvals_are_append_only
  BEFORE UPDATE OR DELETE ON agent_embedding_profile_approvals
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_embedding_profile_approvals_profile_idx
  ON agent_embedding_profile_approvals (profile_id, profile_version, sequence DESC);
