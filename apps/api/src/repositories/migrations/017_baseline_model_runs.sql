CREATE TABLE baseline_model_runs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  snapshot_id TEXT NOT NULL,
  name TEXT NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('yield-percent', 'outcome')),
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status = 'completed'),
  algorithm TEXT NOT NULL CHECK (
    algorithm IN ('ridge-regression', 'multinomial-logistic-regression')
  ),
  algorithm_version TEXT NOT NULL,
  feature_profile TEXT NOT NULL,
  evaluation_protocol TEXT NOT NULL,
  random_seed INTEGER NOT NULL CHECK (random_seed > 0),
  parameters JSONB NOT NULL CHECK (jsonb_typeof(parameters) = 'object'),
  readiness JSONB NOT NULL CHECK (jsonb_typeof(readiness) = 'object'),
  metrics JSONB NOT NULL CHECK (jsonb_typeof(metrics) = 'object'),
  uncertainty JSONB NOT NULL CHECK (jsonb_typeof(uncertainty) = 'object'),
  diagnostics JSONB NOT NULL CHECK (jsonb_typeof(diagnostics) = 'object'),
  artifact JSONB NOT NULL CHECK (jsonb_typeof(artifact) = 'object'),
  predictions JSONB NOT NULL CHECK (jsonb_typeof(predictions) = 'array'),
  created_by TEXT NOT NULL DEFAULT 'researcher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  immutable BOOLEAN NOT NULL DEFAULT TRUE CHECK (immutable),
  UNIQUE (project_id, id),
  FOREIGN KEY (project_id, snapshot_id)
    REFERENCES modeling_dataset_snapshots(project_id, id),
  CHECK (
    (target_type = 'yield-percent' AND algorithm = 'ridge-regression')
    OR
    (target_type = 'outcome' AND algorithm = 'multinomial-logistic-regression')
  )
);

CREATE INDEX baseline_model_runs_project_idx
  ON baseline_model_runs (project_id, created_at DESC, id DESC);
CREATE INDEX baseline_model_runs_snapshot_idx
  ON baseline_model_runs (snapshot_id, created_at DESC, id DESC);

CREATE OR REPLACE FUNCTION enforce_baseline_model_run_source()
RETURNS TRIGGER AS $$
DECLARE
  snapshot modeling_dataset_snapshots%ROWTYPE;
BEGIN
  SELECT * INTO snapshot
  FROM modeling_dataset_snapshots
  WHERE id = NEW.snapshot_id;

  IF NOT FOUND
    OR snapshot.project_id <> NEW.project_id
    OR snapshot.target_type <> NEW.target_type
    OR snapshot.split_ready IS NOT TRUE
    OR snapshot.status <> 'ready' THEN
    RAISE EXCEPTION 'Baseline model runs require a ready immutable snapshot from the same Project and target.';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER baseline_model_run_source_guard
BEFORE INSERT ON baseline_model_runs
FOR EACH ROW EXECUTE FUNCTION enforce_baseline_model_run_source();

CREATE TRIGGER baseline_model_runs_append_only
BEFORE UPDATE OR DELETE ON baseline_model_runs
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
