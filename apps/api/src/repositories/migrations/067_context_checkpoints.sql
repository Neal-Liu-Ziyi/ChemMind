CREATE TABLE agent_context_checkpoints (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  context_manifest_id TEXT NOT NULL REFERENCES agent_context_manifests(id) ON DELETE CASCADE,
  checkpoint_version TEXT NOT NULL,
  run_state_version INTEGER NOT NULL CHECK (run_state_version > 0),
  run_status TEXT NOT NULL,
  workflow_protocol_id TEXT NOT NULL,
  workflow_protocol_version INTEGER NOT NULL CHECK (workflow_protocol_version > 0),
  snapshot JSONB NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  checkpoint_hash TEXT NOT NULL,
  preservation_contract_hash TEXT,
  next_goal TEXT NOT NULL,
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (context_manifest_id)
);

CREATE TABLE agent_context_checkpoint_resume_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  checkpoint_id TEXT NOT NULL REFERENCES agent_context_checkpoints(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  resume_version TEXT NOT NULL,
  resumed_at_run_state_version INTEGER NOT NULL CHECK (resumed_at_run_state_version > 0),
  receipt JSONB NOT NULL CHECK (jsonb_typeof(receipt) = 'object'),
  resume_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher',
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE agent_context_manifests
  ADD COLUMN context_checkpoint_id TEXT REFERENCES agent_context_checkpoints(id);

CREATE TRIGGER agent_context_checkpoints_are_append_only
  BEFORE UPDATE OR DELETE ON agent_context_checkpoints
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_context_checkpoint_resume_events_are_append_only
  BEFORE UPDATE OR DELETE ON agent_context_checkpoint_resume_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_context_checkpoints_run_idx ON agent_context_checkpoints (run_id, sequence);
CREATE INDEX agent_context_checkpoint_resume_run_idx ON agent_context_checkpoint_resume_events (run_id, sequence);
