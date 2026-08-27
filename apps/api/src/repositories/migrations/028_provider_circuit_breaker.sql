CREATE TABLE provider_circuit_policies (
  policy_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  status TEXT NOT NULL CHECK (status IN ('active', 'deprecated')),
  policy JSONB NOT NULL CHECK (jsonb_typeof(policy) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (policy_id, version)
);

INSERT INTO provider_circuit_policies (policy_id, version, status, policy)
VALUES (
  'model-provider-circuit-v1', 1, 'active',
  '{"failureThreshold":3,"failureWindowSeconds":60,"baseOpenSeconds":10,"maxOpenSeconds":300,"maxConcurrentRequests":2,"halfOpenMaxRequests":1}'::jsonb
);

CREATE TABLE provider_circuit_states (
  provider_key TEXT PRIMARY KEY,
  provider_label TEXT NOT NULL,
  policy_id TEXT NOT NULL,
  policy_version INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('closed', 'open', 'half-open')),
  consecutive_failures INTEGER NOT NULL DEFAULT 0 CHECK (consecutive_failures >= 0),
  open_count INTEGER NOT NULL DEFAULT 0 CHECK (open_count >= 0),
  active_requests INTEGER NOT NULL DEFAULT 0 CHECK (active_requests >= 0),
  half_open_in_flight INTEGER NOT NULL DEFAULT 0 CHECK (half_open_in_flight >= 0),
  opened_at TIMESTAMPTZ,
  next_probe_at TIMESTAMPTZ,
  last_failure_at TIMESTAMPTZ,
  last_success_at TIMESTAMPTZ,
  state_version INTEGER NOT NULL DEFAULT 1 CHECK (state_version > 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (policy_id, policy_version)
    REFERENCES provider_circuit_policies(policy_id, version)
);

CREATE TABLE provider_health_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  provider_key TEXT NOT NULL REFERENCES provider_circuit_states(provider_key),
  run_id TEXT REFERENCES agent_runs(id) ON DELETE SET NULL,
  step_id TEXT REFERENCES agent_steps(id) ON DELETE SET NULL,
  context_manifest_id TEXT REFERENCES agent_context_manifests(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'request-allowed', 'request-blocked', 'request-succeeded',
    'request-failed', 'request-released', 'circuit-opened',
    'circuit-half-open', 'circuit-closed'
  )),
  state_before TEXT NOT NULL CHECK (state_before IN ('closed', 'open', 'half-open')),
  state_after TEXT NOT NULL CHECK (state_after IN ('closed', 'open', 'half-open')),
  decision TEXT NOT NULL CHECK (decision IN ('allowed', 'blocked', 'succeeded', 'failed', 'released')),
  reason_code TEXT NOT NULL,
  status_code INTEGER,
  error_code TEXT,
  latency_ms INTEGER CHECK (latency_ms IS NULL OR latency_ms >= 0),
  retry_at TIMESTAMPTZ,
  details JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER provider_circuit_policies_are_append_only
  BEFORE UPDATE OR DELETE ON provider_circuit_policies
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER provider_health_events_are_append_only
  BEFORE UPDATE OR DELETE ON provider_health_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX provider_health_events_provider_sequence_idx
  ON provider_health_events (provider_key, sequence DESC);

CREATE INDEX provider_health_events_run_sequence_idx
  ON provider_health_events (run_id, sequence);
