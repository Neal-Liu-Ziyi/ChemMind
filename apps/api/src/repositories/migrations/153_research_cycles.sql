CREATE TABLE research_cycles (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 session_id TEXT NOT NULL REFERENCES research_chat_sessions(id),
 request_id TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('active','stopping','completed','failed','stopped')),
 control_hash TEXT NOT NULL,
 limits JSONB NOT NULL,
 reason TEXT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 deadline TIMESTAMPTZ NOT NULL,
 UNIQUE(project_id,request_id)
);
CREATE UNIQUE INDEX research_cycle_one_active ON research_cycles(project_id) WHERE state IN ('active','stopping');
CREATE TABLE research_cycle_rounds (
 cycle_id TEXT NOT NULL REFERENCES research_cycles(id) ON DELETE CASCADE,
 ordinal INTEGER NOT NULL CHECK(ordinal BETWEEN 1 AND 6),
 job_id TEXT NOT NULL UNIQUE REFERENCES research_chat_jobs(id),
 action_id TEXT REFERENCES research_action_runs(id),
 decision_id TEXT,
 charged_tokens INTEGER,
 charged_calls INTEGER,
 accounting_basis TEXT,
 action_done BOOLEAN NOT NULL DEFAULT FALSE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(cycle_id,ordinal)
);
CREATE TABLE research_cycle_events (
 id BIGSERIAL PRIMARY KEY,
 cycle_id TEXT NOT NULL REFERENCES research_cycles(id) ON DELETE CASCADE,
 kind TEXT NOT NULL,
 detail JSONB NOT NULL DEFAULT '{}',
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TRIGGER research_cycle_event_immutable BEFORE UPDATE ON research_cycle_events FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER research_cycle_state_progress AFTER UPDATE OF state ON research_cycles FOR EACH ROW WHEN(OLD.state IS DISTINCT FROM NEW.state) EXECUTE FUNCTION enqueue_research_progress_refresh();
