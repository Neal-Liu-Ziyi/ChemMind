ALTER TABLE agent_compression_evaluation_cases
  ADD COLUMN benchmark_key TEXT NOT NULL DEFAULT 'legacy-unmatched';

CREATE TABLE agent_compression_profile_drift_evaluations (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL,
  parent_profile_version INTEGER NOT NULL,
  candidate_profile_version INTEGER NOT NULL,
  drift_version TEXT NOT NULL,
  execution_mode TEXT NOT NULL CHECK (execution_mode = 'replay-only'),
  parent_profile_content_hash TEXT NOT NULL,
  candidate_profile_content_hash TEXT NOT NULL,
  parent_set_id TEXT NOT NULL REFERENCES agent_compression_evaluation_sets(id) ON DELETE CASCADE,
  candidate_set_id TEXT NOT NULL REFERENCES agent_compression_evaluation_sets(id) ON DELETE CASCADE,
  parent_set_hash TEXT NOT NULL,
  candidate_set_hash TEXT NOT NULL,
  matched_benchmark_keys JSONB NOT NULL CHECK (jsonb_typeof(matched_benchmark_keys) = 'array'),
  threshold_policy JSONB NOT NULL CHECK (jsonb_typeof(threshold_policy) = 'object'),
  metrics JSONB NOT NULL CHECK (jsonb_typeof(metrics) = 'object'),
  gates JSONB NOT NULL CHECK (jsonb_typeof(gates) = 'object'),
  external_calls JSONB NOT NULL CHECK (jsonb_typeof(external_calls) = 'object'),
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  harmful_guideline BOOLEAN NOT NULL,
  drift_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, parent_profile_version)
    REFERENCES agent_context_compression_profiles(id, version),
  FOREIGN KEY (profile_id, candidate_profile_version)
    REFERENCES agent_context_compression_profiles(id, version),
  CHECK (candidate_profile_version > parent_profile_version)
);

ALTER TABLE agent_compression_profile_decisions
  ADD COLUMN drift_evaluation_id TEXT REFERENCES agent_compression_profile_drift_evaluations(id),
  ADD COLUMN drift_hash TEXT,
  ADD CONSTRAINT agent_compression_profile_decision_drift_pair
    CHECK ((drift_evaluation_id IS NULL AND drift_hash IS NULL) OR (drift_evaluation_id IS NOT NULL AND drift_hash IS NOT NULL));

CREATE TABLE agent_compression_profile_rollbacks (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL,
  current_profile_version INTEGER NOT NULL,
  target_profile_version INTEGER NOT NULL,
  current_profile_content_hash TEXT NOT NULL,
  target_profile_content_hash TEXT NOT NULL,
  target_profile_decision_id TEXT NOT NULL REFERENCES agent_compression_profile_decisions(id),
  drift_evaluation_id TEXT NOT NULL REFERENCES agent_compression_profile_drift_evaluations(id),
  drift_hash TEXT NOT NULL,
  checkpoint_id TEXT NOT NULL REFERENCES agent_context_checkpoints(id),
  checkpoint_hash TEXT NOT NULL,
  resume_event_id TEXT NOT NULL REFERENCES agent_context_checkpoint_resume_events(id),
  resume_hash TEXT NOT NULL,
  rollback_version TEXT NOT NULL,
  receipt JSONB NOT NULL CHECK (jsonb_typeof(receipt) = 'object'),
  rollback_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, current_profile_version)
    REFERENCES agent_context_compression_profiles(id, version),
  FOREIGN KEY (profile_id, target_profile_version)
    REFERENCES agent_context_compression_profiles(id, version),
  CHECK (current_profile_version > target_profile_version),
  UNIQUE (profile_id, current_profile_version)
);

CREATE TRIGGER agent_compression_profile_drift_evaluations_are_append_only
  BEFORE UPDATE OR DELETE ON agent_compression_profile_drift_evaluations
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_compression_profile_rollbacks_are_append_only
  BEFORE UPDATE OR DELETE ON agent_compression_profile_rollbacks
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_compression_profile_drift_profile_idx
  ON agent_compression_profile_drift_evaluations (profile_id, candidate_profile_version, sequence DESC);
CREATE INDEX agent_compression_profile_rollbacks_run_idx
  ON agent_compression_profile_rollbacks (run_id, sequence);
