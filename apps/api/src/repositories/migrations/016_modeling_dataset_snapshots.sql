CREATE TABLE modeling_dataset_snapshots (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  schema_version TEXT NOT NULL,
  feature_profile TEXT NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('yield-percent', 'outcome')),
  information_cutoff TIMESTAMPTZ NOT NULL,
  split_strategy TEXT NOT NULL CHECK (split_strategy = 'temporal-grouped'),
  test_fraction NUMERIC(4, 3) NOT NULL CHECK (test_fraction >= 0.1 AND test_fraction <= 0.5),
  status TEXT NOT NULL CHECK (status IN ('ready', 'insufficient-split')),
  total_row_count INTEGER NOT NULL CHECK (total_row_count >= 0),
  included_row_count INTEGER NOT NULL CHECK (included_row_count > 0),
  excluded_row_count INTEGER NOT NULL CHECK (excluded_row_count >= 0),
  train_row_count INTEGER NOT NULL CHECK (train_row_count > 0),
  test_row_count INTEGER NOT NULL CHECK (test_row_count >= 0),
  group_count INTEGER NOT NULL CHECK (group_count > 0),
  split_ready BOOLEAN NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'researcher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  immutable BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (project_id, id),
  CHECK (total_row_count = included_row_count + excluded_row_count),
  CHECK (included_row_count = train_row_count + test_row_count),
  CHECK (split_ready = (train_row_count > 0 AND test_row_count > 0)),
  CHECK ((status = 'ready' AND split_ready) OR (status = 'insufficient-split' AND NOT split_ready))
);

CREATE TABLE modeling_dataset_rows (
  id TEXT PRIMARY KEY,
  snapshot_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  source_reaction_id TEXT NOT NULL,
  reaction_revision_number INTEGER NOT NULL CHECK (reaction_revision_number > 0),
  source_evidence_id TEXT NOT NULL REFERENCES evidence_records(id),
  reaction_observed_at TIMESTAMPTZ NOT NULL,
  reaction_available_at TIMESTAMPTZ NOT NULL,
  reaction_structure_encoding_id TEXT REFERENCES reaction_structure_encodings(id),
  encoding_created_at TIMESTAMPTZ,
  eligibility_status TEXT NOT NULL CHECK (eligibility_status IN ('included', 'excluded')),
  exclusion_reasons JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(exclusion_reasons) = 'array'),
  partition TEXT NOT NULL CHECK (partition IN ('train', 'test', 'excluded')),
  group_key TEXT NOT NULL DEFAULT '',
  target_value JSONB,
  features JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(features) = 'object'),
  provenance JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(provenance) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (snapshot_id, source_reaction_id),
  FOREIGN KEY (project_id, snapshot_id)
    REFERENCES modeling_dataset_snapshots(project_id, id) ON DELETE CASCADE,
  FOREIGN KEY (project_id, source_reaction_id)
    REFERENCES reaction_records(project_id, id),
  CHECK (
    (eligibility_status = 'included'
      AND partition IN ('train', 'test')
      AND jsonb_array_length(exclusion_reasons) = 0
      AND group_key <> ''
      AND target_value IS NOT NULL
      AND reaction_structure_encoding_id IS NOT NULL
      AND encoding_created_at IS NOT NULL
      AND features <> '{}'::jsonb)
    OR
    (eligibility_status = 'excluded'
      AND partition = 'excluded'
      AND jsonb_array_length(exclusion_reasons) > 0
      AND group_key = ''
      AND features = '{}'::jsonb)
  )
);

CREATE INDEX modeling_dataset_snapshots_project_idx
  ON modeling_dataset_snapshots (project_id, created_at DESC, id DESC);
CREATE INDEX modeling_dataset_rows_snapshot_idx
  ON modeling_dataset_rows (snapshot_id, partition, reaction_available_at, id);
CREATE INDEX modeling_dataset_rows_reaction_idx
  ON modeling_dataset_rows (project_id, source_reaction_id);

CREATE OR REPLACE FUNCTION enforce_modeling_dataset_row_source()
RETURNS TRIGGER AS $$
DECLARE
  snapshot modeling_dataset_snapshots%ROWTYPE;
  reaction reaction_records%ROWTYPE;
  evidence evidence_records%ROWTYPE;
  encoding reaction_structure_encodings%ROWTYPE;
BEGIN
  SELECT * INTO snapshot FROM modeling_dataset_snapshots WHERE id = NEW.snapshot_id;
  SELECT * INTO reaction FROM reaction_records WHERE id = NEW.source_reaction_id;
  SELECT * INTO evidence FROM evidence_records WHERE id = NEW.source_evidence_id;

  IF snapshot.id IS NULL
    OR reaction.id IS NULL
    OR evidence.id IS NULL
    OR snapshot.project_id <> NEW.project_id
    OR reaction.project_id <> NEW.project_id
    OR reaction.revision_number <> NEW.reaction_revision_number
    OR reaction.source_evidence_id <> NEW.source_evidence_id
    OR reaction.observed_at <> NEW.reaction_observed_at
    OR reaction.available_to_system_at <> NEW.reaction_available_at
    OR evidence.project_id <> NEW.project_id THEN
    RAISE EXCEPTION 'Modeling dataset rows must preserve their Project-owned Reaction and Evidence sources.';
  END IF;

  IF NEW.reaction_structure_encoding_id IS NOT NULL THEN
    SELECT * INTO encoding
    FROM reaction_structure_encodings
    WHERE id = NEW.reaction_structure_encoding_id;
    IF NOT FOUND
      OR encoding.project_id <> NEW.project_id
      OR encoding.reaction_id <> NEW.source_reaction_id
      OR encoding.created_at <> NEW.encoding_created_at THEN
      RAISE EXCEPTION 'Modeling dataset encoding provenance does not match its source Reaction.';
    END IF;
  END IF;

  IF NEW.eligibility_status = 'included' AND (
    reaction.available_to_system_at > snapshot.information_cutoff
    OR evidence.available_to_system_at > snapshot.information_cutoff
    OR encoding.status <> 'validated'
    OR encoding.created_at > snapshot.information_cutoff
  ) THEN
    RAISE EXCEPTION 'Included modeling rows must have validated sources available at the snapshot cutoff.';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER modeling_dataset_row_source_guard
BEFORE INSERT ON modeling_dataset_rows
FOR EACH ROW EXECUTE FUNCTION enforce_modeling_dataset_row_source();

CREATE TRIGGER modeling_dataset_snapshots_append_only
BEFORE UPDATE OR DELETE ON modeling_dataset_snapshots
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER modeling_dataset_rows_append_only
BEFORE UPDATE OR DELETE ON modeling_dataset_rows
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
