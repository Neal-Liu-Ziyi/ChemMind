CREATE TABLE experiment_result_records (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  experiment_id TEXT NOT NULL,
  candidate_id TEXT NOT NULL,
  hypothesis_id TEXT NOT NULL,
  evidence_id TEXT NOT NULL,
  reaction_id TEXT NOT NULL,
  hypothesis_outcome TEXT NOT NULL
    CHECK (hypothesis_outcome IN ('supported', 'contradicted', 'inconclusive')),
  reaction_outcome TEXT NOT NULL
    CHECK (reaction_outcome IN ('success', 'failure', 'inconclusive', 'unknown')),
  information_cutoff TIMESTAMPTZ NOT NULL,
  modeling_dataset_snapshot_id TEXT,
  model_run_id TEXT,
  observed_at TIMESTAMPTZ NOT NULL,
  available_to_system_at TIMESTAMPTZ NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  submission_key TEXT NOT NULL,
  summary TEXT NOT NULL,
  evidence_confidence NUMERIC(4, 3) NOT NULL
    CHECK (evidence_confidence >= 0 AND evidence_confidence <= 1),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  provenance JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by TEXT NOT NULL DEFAULT 'researcher',
  immutable BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (project_id, id),
  UNIQUE (project_id, experiment_id),
  UNIQUE (project_id, submission_key),
  CONSTRAINT experiment_result_availability_order
    CHECK (available_to_system_at >= observed_at),
  CONSTRAINT experiment_result_cutoff_order
    CHECK (recorded_at >= information_cutoff),
  FOREIGN KEY (project_id, hypothesis_id)
    REFERENCES hypotheses(project_id, id),
  FOREIGN KEY (project_id, evidence_id)
    REFERENCES evidence_records(project_id, id),
  FOREIGN KEY (project_id, reaction_id)
    REFERENCES reaction_records(project_id, id),
  FOREIGN KEY (project_id, modeling_dataset_snapshot_id)
    REFERENCES modeling_dataset_snapshots(project_id, id),
  FOREIGN KEY (project_id, model_run_id)
    REFERENCES baseline_model_runs(project_id, id)
);

CREATE OR REPLACE FUNCTION enforce_experiment_result_model_provenance()
RETURNS TRIGGER AS $$
DECLARE
  source_snapshot_id TEXT;
BEGIN
  IF NEW.model_run_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT snapshot_id INTO source_snapshot_id
  FROM baseline_model_runs
  WHERE project_id = NEW.project_id AND id = NEW.model_run_id;

  IF source_snapshot_id IS NULL
     OR NEW.modeling_dataset_snapshot_id IS NULL
     OR source_snapshot_id <> NEW.modeling_dataset_snapshot_id THEN
    RAISE EXCEPTION 'Experiment result model provenance must reference the Model Run source snapshot.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER experiment_result_model_provenance_guard
BEFORE INSERT ON experiment_result_records
FOR EACH ROW EXECUTE FUNCTION enforce_experiment_result_model_provenance();

CREATE TRIGGER experiment_result_records_are_append_only
BEFORE UPDATE OR DELETE ON experiment_result_records
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX experiment_result_records_project_time_idx
  ON experiment_result_records (project_id, available_to_system_at DESC, recorded_at DESC);

CREATE INDEX experiment_result_records_reaction_idx
  ON experiment_result_records (reaction_id);
