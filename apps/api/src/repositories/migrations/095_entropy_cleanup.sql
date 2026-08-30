CREATE TABLE agent_entropy_cleanup_actions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  audit_id TEXT NOT NULL REFERENCES agent_entropy_audits(id) ON DELETE CASCADE,
  resource_id TEXT NOT NULL,
  category TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('release', 'revoke', 'destroy', 'cancel', 'isolate')),
  cleanup_version TEXT NOT NULL,
  receipt JSONB NOT NULL CHECK (jsonb_typeof(receipt) = 'object'),
  cleanup_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status = 'completed'),
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_entropy_cleanup_actions_are_append_only
BEFORE UPDATE OR DELETE ON agent_entropy_cleanup_actions
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_entropy_cleanup_actions_run_idx
ON agent_entropy_cleanup_actions (run_id, sequence);
