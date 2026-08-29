CREATE TABLE agent_entropy_audits (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  audit_version TEXT NOT NULL,
  findings JSONB NOT NULL CHECK (jsonb_typeof(findings) = 'array'),
  finding_count INTEGER NOT NULL CHECK (finding_count >= 0),
  entropy_delta INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('clean', 'review-required')),
  high_risk BOOLEAN NOT NULL,
  audit_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed = TRUE),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (run_id, idempotency_key)
);

CREATE TABLE agent_human_interventions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  step_id TEXT REFERENCES agent_steps(id) ON DELETE SET NULL,
  intervention_version TEXT NOT NULL,
  intervention_type TEXT NOT NULL,
  reason TEXT NOT NULL,
  avoidable BOOLEAN NOT NULL,
  burden_level INTEGER NOT NULL CHECK (burden_level BETWEEN 0 AND 3),
  burden_minutes NUMERIC(10,2) NOT NULL CHECK (burden_minutes >= 0),
  harness_gap TEXT,
  changed_resource_ids JSONB NOT NULL CHECK (jsonb_typeof(changed_resource_ids) = 'array'),
  intervention_hash TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed = TRUE),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (run_id, idempotency_key)
);

CREATE TRIGGER agent_entropy_audits_are_append_only
  BEFORE UPDATE OR DELETE ON agent_entropy_audits
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_human_interventions_are_append_only
  BEFORE UPDATE OR DELETE ON agent_human_interventions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_entropy_audits_run_idx ON agent_entropy_audits (run_id, sequence);
CREATE INDEX agent_human_interventions_run_idx ON agent_human_interventions (run_id, sequence);
