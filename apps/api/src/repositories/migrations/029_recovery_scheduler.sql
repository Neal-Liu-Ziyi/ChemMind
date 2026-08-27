CREATE TABLE agent_recovery_jobs (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  recovery_attempt_id TEXT NOT NULL UNIQUE REFERENCES agent_recovery_attempts(id),
  action TEXT NOT NULL CHECK (action = 'retry-provider'),
  status TEXT NOT NULL CHECK (status IN (
    'pending', 'leased', 'running', 'completed', 'failed', 'cancelled', 'dead-letter'
  )),
  priority INTEGER NOT NULL DEFAULT 100 CHECK (priority >= 0 AND priority <= 1000),
  due_at TIMESTAMPTZ NOT NULL,
  payload JSONB NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  idempotency_key TEXT NOT NULL UNIQUE,
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 3 CHECK (max_attempts > 0),
  lease_token TEXT,
  lease_owner TEXT,
  lease_expires_at TIMESTAMPTZ,
  heartbeat_at TIMESTAMPTZ,
  last_error JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE agent_recovery_job_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES agent_recovery_jobs(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'scheduled', 'leased', 'heartbeat', 'started', 'circuit-deferred',
    'completed', 'failed', 'lease-expired', 'cancelled', 'dead-letter'
  )),
  from_status TEXT,
  to_status TEXT NOT NULL,
  worker_id TEXT,
  attempt_number INTEGER NOT NULL CHECK (attempt_number >= 0),
  reason_code TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_recovery_job_events_are_append_only
  BEFORE UPDATE OR DELETE ON agent_recovery_job_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_recovery_jobs_due_idx
  ON agent_recovery_jobs (status, due_at, priority, created_at);

CREATE INDEX agent_recovery_jobs_run_idx
  ON agent_recovery_jobs (run_id, created_at DESC);

CREATE INDEX agent_recovery_job_events_job_sequence_idx
  ON agent_recovery_job_events (job_id, sequence);
