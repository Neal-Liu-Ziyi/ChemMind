CREATE TABLE procurement_preferences (
 scope_key TEXT PRIMARY KEY,
 settings JSONB NOT NULL,
 revision INTEGER NOT NULL DEFAULT 1,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE procurement_imports (
 id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 filename TEXT NOT NULL, sha256 TEXT NOT NULL, contents BYTEA NOT NULL,
 preview JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE procurement_quotes (
 id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 quote JSONB NOT NULL, superseded BOOLEAN NOT NULL DEFAULT FALSE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE recommendation_runs (
 id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 origin_kind TEXT NOT NULL CHECK(origin_kind IN ('exploration','scheme')),
 origin_id TEXT NOT NULL, request_key TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','completed','failed','paused')),
 input JSONB, checkpoint JSONB NOT NULL DEFAULT '{}', result JSONB,
 used_calls INTEGER NOT NULL DEFAULT 0, max_calls INTEGER NOT NULL DEFAULT 36,
 lease_token TEXT, lease_until TIMESTAMPTZ, error TEXT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(project_id,request_key)
);
CREATE INDEX recommendation_queue ON recommendation_runs(status,created_at);
CREATE INDEX recommendation_origin ON recommendation_runs(project_id,origin_kind,origin_id,created_at DESC);
CREATE TABLE recommendation_freezes (
 id TEXT PRIMARY KEY, run_id TEXT NOT NULL REFERENCES recommendation_runs(id) ON DELETE CASCADE,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 snapshot JSONB NOT NULL, snapshot_hash TEXT NOT NULL,
 recording_mode TEXT NOT NULL CHECK(recording_mode IN ('prospective','retrospective')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(run_id)
);
CREATE TABLE recommendation_observations (
 id TEXT PRIMARY KEY, freeze_id TEXT NOT NULL REFERENCES recommendation_freezes(id) ON DELETE CASCADE,
 candidate_id TEXT NOT NULL, observation JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE FUNCTION preserve_recommendation_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Recommendation snapshots and observations are append-only'; END;
$$;
CREATE TRIGGER recommendation_freeze_immutable BEFORE UPDATE ON recommendation_freezes FOR EACH ROW EXECUTE FUNCTION preserve_recommendation_snapshot();
CREATE TRIGGER recommendation_observation_immutable BEFORE UPDATE ON recommendation_observations FOR EACH ROW EXECUTE FUNCTION preserve_recommendation_snapshot();
CREATE FUNCTION preserve_completed_recommendation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.status='completed' THEN RAISE EXCEPTION 'Completed recommendation is immutable; create a new version'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER recommendation_completed_immutable BEFORE UPDATE ON recommendation_runs FOR EACH ROW EXECUTE FUNCTION preserve_completed_recommendation();
CREATE INDEX procurement_project_quotes ON procurement_quotes(project_id) WHERE NOT superseded;
