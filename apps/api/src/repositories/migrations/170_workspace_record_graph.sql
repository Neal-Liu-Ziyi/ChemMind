CREATE TABLE workspace_record_graph_snapshots (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 snapshot_hash TEXT NOT NULL,
 projection_version TEXT NOT NULL,
 payload JSONB NOT NULL CHECK(jsonb_typeof(payload)='object'),
 created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(project_id,snapshot_hash)
);
CREATE TRIGGER workspace_record_graph_immutable BEFORE UPDATE OR DELETE ON workspace_record_graph_snapshots FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE INDEX workspace_record_graph_history ON workspace_record_graph_snapshots(project_id,created_at DESC);
