CREATE TABLE research_action_runs (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 plan_version INTEGER NOT NULL,
 input_hash TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind='measurement-check'),
 state TEXT NOT NULL CHECK(state IN ('queued','running','completed','failed','cancelled','stale')),
 input JSONB NOT NULL,
 result JSONB,
 attempts INTEGER NOT NULL DEFAULT 0,
 lease_token TEXT,
 lease_until TIMESTAMPTZ,
 error_code TEXT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(project_id,input_hash)
);
CREATE TABLE research_action_events (
 id BIGSERIAL PRIMARY KEY,
 action_id TEXT NOT NULL REFERENCES research_action_runs(id) ON DELETE CASCADE,
 state TEXT NOT NULL,
 detail JSONB NOT NULL DEFAULT '{}',
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TRIGGER research_action_events_immutable BEFORE UPDATE ON research_action_events FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE FUNCTION protect_research_action_inputs() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.input IS DISTINCT FROM NEW.input OR OLD.input_hash IS DISTINCT FROM NEW.input_hash OR OLD.project_id IS DISTINCT FROM NEW.project_id OR OLD.kind IS DISTINCT FROM NEW.kind OR OLD.plan_version IS DISTINCT FROM NEW.plan_version THEN
  RAISE EXCEPTION 'Research action inputs are immutable';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER research_action_inputs_immutable BEFORE UPDATE ON research_action_runs FOR EACH ROW EXECUTE FUNCTION protect_research_action_inputs();
CREATE TRIGGER progress_action_completed AFTER UPDATE OF state ON research_action_runs FOR EACH ROW
WHEN(OLD.state IS DISTINCT FROM NEW.state AND NEW.state IN ('completed','failed','cancelled','stale')) EXECUTE FUNCTION enqueue_research_progress_refresh();
