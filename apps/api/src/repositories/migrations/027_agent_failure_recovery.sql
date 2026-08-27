CREATE TABLE agent_failure_attributions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT REFERENCES agent_steps(id) ON DELETE SET NULL,
  observed TEXT NOT NULL,
  expected TEXT NOT NULL,
  failure_type TEXT NOT NULL CHECK (failure_type IN (
    'F_CONTEXT', 'F_TOOL', 'F_RETRIEVAL', 'F_MEMORY', 'F_PERMISSION',
    'F_AUTH', 'F_ENVIRONMENT', 'F_FEEDBACK', 'F_VERIFICATION',
    'F_RECOVERY', 'F_ENTROPY', 'F_MODEL', 'F_UNKNOWN'
  )),
  evidence_event_ids JSONB NOT NULL CHECK (jsonb_typeof(evidence_event_ids) = 'array'),
  alternative_explanations JSONB NOT NULL CHECK (jsonb_typeof(alternative_explanations) = 'array'),
  confidence NUMERIC(5,4) NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  next_diagnostic_action TEXT NOT NULL,
  recommended_route TEXT NOT NULL CHECK (recommended_route IN (
    'reduce-context', 'revise-query', 'retry-provider', 'escalate', 'stop-unsafe', 'fail'
  )),
  recoverable BOOLEAN NOT NULL,
  reason_codes JSONB NOT NULL CHECK (jsonb_typeof(reason_codes) = 'array'),
  failure_fingerprint TEXT NOT NULL,
  strategy_fingerprint TEXT NOT NULL,
  strategy JSONB NOT NULL CHECK (jsonb_typeof(strategy) = 'object'),
  no_progress BOOLEAN NOT NULL DEFAULT FALSE,
  recovery_attempt_count INTEGER NOT NULL CHECK (recovery_attempt_count >= 0),
  max_recovery_attempts INTEGER NOT NULL CHECK (max_recovery_attempts >= 0),
  created_by TEXT NOT NULL DEFAULT 'verifier-auditor',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_recovery_attempts (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  failure_attribution_id TEXT NOT NULL REFERENCES agent_failure_attributions(id),
  attempt_number INTEGER NOT NULL CHECK (attempt_number > 0),
  action TEXT NOT NULL CHECK (action IN ('reduce-context', 'revise-query', 'retry-provider')),
  change_summary TEXT NOT NULL,
  revised_query TEXT,
  context_profile JSONB,
  backoff_seconds INTEGER NOT NULL DEFAULT 0 CHECK (backoff_seconds >= 0 AND backoff_seconds <= 300),
  status TEXT NOT NULL CHECK (status IN ('accepted', 'completed', 'failed')),
  created_by TEXT NOT NULL DEFAULT 'researcher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (run_id, attempt_number)
);

CREATE TRIGGER agent_failure_attributions_are_append_only
  BEFORE UPDATE OR DELETE ON agent_failure_attributions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER agent_recovery_attempts_are_append_only
  BEFORE UPDATE OR DELETE ON agent_recovery_attempts
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_failure_attributions_run_sequence_idx
  ON agent_failure_attributions (run_id, sequence);

CREATE INDEX agent_recovery_attempts_run_sequence_idx
  ON agent_recovery_attempts (run_id, sequence);
