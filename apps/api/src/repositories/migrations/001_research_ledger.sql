CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL,
  privacy TEXT NOT NULL,
  cycle INTEGER NOT NULL DEFAULT 0 CHECK (cycle >= 0),
  objective TEXT NOT NULL,
  constraints JSONB NOT NULL DEFAULT '[]'::jsonb,
  success_criteria JSONB NOT NULL DEFAULT '[]'::jsonb,
  budget_notes TEXT NOT NULL DEFAULT '',
  safety_constraints JSONB NOT NULL DEFAULT '[]'::jsonb,
  stop_conditions JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS research_workspaces (
  project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  hypotheses JSONB NOT NULL DEFAULT '[]'::jsonb,
  candidates JSONB NOT NULL DEFAULT '[]'::jsonb,
  experiments JSONB NOT NULL DEFAULT '[]'::jsonb,
  revision BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS evidence_records (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  cycle INTEGER NOT NULL DEFAULT 0 CHECK (cycle >= 0),
  type TEXT NOT NULL CHECK (type IN ('literature', 'success', 'failure', 'unknown', 'observation')),
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('literature', 'experiment', 'dataset', 'researcher-note', 'instrument', 'system')),
  source_title TEXT NOT NULL,
  source_locator TEXT NOT NULL DEFAULT '',
  evidence_basis TEXT NOT NULL CHECK (evidence_basis IN ('reported', 'observed', 'inferred')),
  provenance JSONB NOT NULL DEFAULT '{}'::jsonb,
  confidence NUMERIC(4, 3) NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  observed_at TIMESTAMPTZ NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  available_to_system_at TIMESTAMPTZ NOT NULL,
  linked_hypotheses JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by TEXT NOT NULL DEFAULT 'researcher',
  immutable BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT evidence_availability_order CHECK (available_to_system_at >= observed_at)
);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  cycle INTEGER NOT NULL DEFAULT 0 CHECK (cycle >= 0),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  actor_type TEXT NOT NULL DEFAULT 'researcher',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  model_version TEXT
);

CREATE INDEX IF NOT EXISTS evidence_project_available_idx
  ON evidence_records (project_id, available_to_system_at DESC);
CREATE INDEX IF NOT EXISTS evidence_project_type_idx
  ON evidence_records (project_id, type);
CREATE INDEX IF NOT EXISTS audit_project_time_idx
  ON audit_events (project_id, occurred_at DESC);

CREATE OR REPLACE FUNCTION prevent_ledger_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('auto_r.allow_ledger_reset', TRUE) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION '% records are append-only', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS evidence_records_are_append_only ON evidence_records;
CREATE TRIGGER evidence_records_are_append_only
  BEFORE UPDATE OR DELETE ON evidence_records
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

DROP TRIGGER IF EXISTS audit_events_are_append_only ON audit_events;
CREATE TRIGGER audit_events_are_append_only
  BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
