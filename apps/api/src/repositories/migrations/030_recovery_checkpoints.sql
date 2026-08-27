CREATE TABLE agent_step_checkpoints (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT REFERENCES agent_steps(id) ON DELETE SET NULL,
  recovery_attempt_id TEXT NOT NULL UNIQUE REFERENCES agent_recovery_attempts(id),
  checkpoint_type TEXT NOT NULL CHECK (checkpoint_type = 'recovery-boundary'),
  run_state_version INTEGER NOT NULL CHECK (run_state_version > 0),
  run_status TEXT NOT NULL CHECK (run_status = 'planned'),
  workflow_protocol_id TEXT NOT NULL,
  workflow_protocol_version INTEGER NOT NULL CHECK (workflow_protocol_version > 0),
  context_manifest_id TEXT REFERENCES agent_context_manifests(id) ON DELETE SET NULL,
  completed_actions JSONB NOT NULL CHECK (jsonb_typeof(completed_actions) = 'array'),
  output_artifact_ids JSONB NOT NULL CHECK (jsonb_typeof(output_artifact_ids) = 'array'),
  source_span_ids JSONB NOT NULL CHECK (jsonb_typeof(source_span_ids) = 'array'),
  tool_invocation_ids JSONB NOT NULL CHECK (jsonb_typeof(tool_invocation_ids) = 'array'),
  unresolved_blockers JSONB NOT NULL CHECK (jsonb_typeof(unresolved_blockers) = 'array'),
  next_goal TEXT NOT NULL,
  resume_payload JSONB NOT NULL CHECK (jsonb_typeof(resume_payload) = 'object'),
  preservation_contract_version TEXT NOT NULL,
  checkpoint_hash TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'harness',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE agent_recovery_jobs
  DROP CONSTRAINT agent_recovery_jobs_recovery_attempt_id_key;

ALTER TABLE agent_recovery_jobs
  ADD COLUMN checkpoint_id TEXT REFERENCES agent_step_checkpoints(id),
  ADD COLUMN parent_job_id TEXT REFERENCES agent_recovery_jobs(id),
  ADD COLUMN resumption_number INTEGER NOT NULL DEFAULT 0 CHECK (resumption_number >= 0 AND resumption_number <= 1);

CREATE TABLE agent_dead_letter_resolutions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  dead_letter_job_id TEXT NOT NULL UNIQUE REFERENCES agent_recovery_jobs(id),
  checkpoint_id TEXT NOT NULL REFERENCES agent_step_checkpoints(id),
  replacement_job_id TEXT NOT NULL UNIQUE REFERENCES agent_recovery_jobs(id),
  expected_run_state_version INTEGER NOT NULL CHECK (expected_run_state_version > 0),
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status = 'requeued'),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE agent_recovery_job_events
  DROP CONSTRAINT agent_recovery_job_events_event_type_check;

ALTER TABLE agent_recovery_job_events
  ADD CONSTRAINT agent_recovery_job_events_event_type_check CHECK (event_type IN (
    'scheduled', 'leased', 'heartbeat', 'started', 'circuit-deferred',
    'completed', 'failed', 'lease-expired', 'cancelled', 'dead-letter', 'requeued'
  ));

CREATE TRIGGER agent_step_checkpoints_are_append_only
  BEFORE UPDATE OR DELETE ON agent_step_checkpoints
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER agent_dead_letter_resolutions_are_append_only
  BEFORE UPDATE OR DELETE ON agent_dead_letter_resolutions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_step_checkpoints_run_sequence_idx
  ON agent_step_checkpoints (run_id, sequence DESC);

CREATE INDEX agent_recovery_jobs_checkpoint_idx
  ON agent_recovery_jobs (checkpoint_id, created_at DESC);

CREATE INDEX agent_dead_letter_resolutions_run_sequence_idx
  ON agent_dead_letter_resolutions (run_id, sequence DESC);
