CREATE TABLE reaction_records (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  cycle INTEGER NOT NULL DEFAULT 0 CHECK (cycle >= 0),
  title TEXT NOT NULL,
  outcome TEXT NOT NULL
    CHECK (outcome IN ('success', 'failure', 'inconclusive', 'unknown')),
  yield_percent NUMERIC(6, 3)
    CHECK (yield_percent IS NULL OR (yield_percent >= 0 AND yield_percent <= 100)),
  selectivity_percent NUMERIC(6, 3)
    CHECK (selectivity_percent IS NULL OR (selectivity_percent >= 0 AND selectivity_percent <= 100)),
  temperature_c NUMERIC(9, 3)
    CHECK (temperature_c IS NULL OR (temperature_c >= -273.15 AND temperature_c <= 1000)),
  duration_hours NUMERIC(12, 4)
    CHECK (duration_hours IS NULL OR duration_hours >= 0),
  notes TEXT NOT NULL DEFAULT '',
  source_evidence_id TEXT NOT NULL,
  observed_at TIMESTAMPTZ NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  available_to_system_at TIMESTAMPTZ NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'researcher',
  immutable BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (project_id, id),
  CONSTRAINT reaction_availability_order
    CHECK (available_to_system_at >= observed_at),
  FOREIGN KEY (project_id, source_evidence_id)
    REFERENCES evidence_records(project_id, id)
);

CREATE TABLE reaction_components (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  reaction_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (
    role IN ('reactant', 'product', 'reagent', 'catalyst', 'ligand', 'base', 'additive', 'solvent')
  ),
  name TEXT NOT NULL DEFAULT '',
  smiles TEXT NOT NULL DEFAULT '',
  amount_value NUMERIC(14, 5) CHECK (amount_value IS NULL OR amount_value >= 0),
  amount_unit TEXT NOT NULL DEFAULT '',
  equivalents NUMERIC(12, 5) CHECK (equivalents IS NULL OR equivalents >= 0),
  position INTEGER NOT NULL CHECK (position >= 0),
  structure_status TEXT NOT NULL DEFAULT 'unvalidated'
    CHECK (structure_status IN ('unvalidated', 'validated', 'invalid')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (reaction_id, position),
  FOREIGN KEY (project_id, reaction_id)
    REFERENCES reaction_records(project_id, id) ON DELETE CASCADE
);

CREATE INDEX reaction_records_project_time_idx
  ON reaction_records (project_id, available_to_system_at DESC, recorded_at DESC);
CREATE INDEX reaction_records_project_outcome_idx
  ON reaction_records (project_id, outcome);
CREATE INDEX reaction_components_reaction_role_idx
  ON reaction_components (reaction_id, role, position);

DROP TRIGGER IF EXISTS reaction_records_are_append_only ON reaction_records;
CREATE TRIGGER reaction_records_are_append_only
  BEFORE UPDATE OR DELETE ON reaction_records
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

DROP TRIGGER IF EXISTS reaction_components_are_append_only ON reaction_components;
CREATE TRIGGER reaction_components_are_append_only
  BEFORE UPDATE OR DELETE ON reaction_components
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
