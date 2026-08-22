CREATE TABLE component_structure_encodings (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  reaction_id TEXT NOT NULL REFERENCES reaction_records(id) ON DELETE CASCADE,
  component_id TEXT NOT NULL REFERENCES reaction_components(id) ON DELETE CASCADE,
  raw_smiles TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('validated', 'invalid')),
  canonical_smiles TEXT NOT NULL DEFAULT '',
  descriptors JSONB NOT NULL DEFAULT '{}'::jsonb,
  morgan_fingerprint TEXT NOT NULL DEFAULT '',
  fingerprint_radius INTEGER NOT NULL CHECK (fingerprint_radius > 0),
  fingerprint_bits INTEGER NOT NULL CHECK (fingerprint_bits > 0),
  toolkit TEXT NOT NULL,
  toolkit_version TEXT NOT NULL,
  encoding_profile TEXT NOT NULL,
  error_code TEXT NOT NULL DEFAULT '',
  error_message TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (component_id, toolkit, toolkit_version, encoding_profile),
  CHECK (
    (status = 'validated'
      AND canonical_smiles <> ''
      AND morgan_fingerprint <> ''
      AND length(morgan_fingerprint) = fingerprint_bits
      AND error_code = ''
      AND error_message = '')
    OR
    (status = 'invalid'
      AND canonical_smiles = ''
      AND morgan_fingerprint = ''
      AND error_code <> ''
      AND error_message <> '')
  )
);

CREATE INDEX component_structure_encodings_reaction_idx
  ON component_structure_encodings (project_id, reaction_id, created_at DESC);

CREATE TABLE reaction_structure_encodings (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  reaction_id TEXT NOT NULL REFERENCES reaction_records(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('validated', 'invalid')),
  canonical_reaction_smiles TEXT NOT NULL DEFAULT '',
  encoded_component_count INTEGER NOT NULL CHECK (encoded_component_count >= 0),
  invalid_component_count INTEGER NOT NULL CHECK (invalid_component_count >= 0),
  toolkit TEXT NOT NULL,
  toolkit_version TEXT NOT NULL,
  encoding_profile TEXT NOT NULL,
  error_summary TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (reaction_id, toolkit, toolkit_version, encoding_profile),
  CHECK (
    (status = 'validated'
      AND canonical_reaction_smiles <> ''
      AND invalid_component_count = 0
      AND error_summary = '')
    OR
    (status = 'invalid'
      AND canonical_reaction_smiles = ''
      AND invalid_component_count > 0
      AND error_summary <> '')
  )
);

CREATE INDEX reaction_structure_encodings_project_idx
  ON reaction_structure_encodings (project_id, created_at DESC);

CREATE OR REPLACE FUNCTION enforce_component_encoding_source()
RETURNS TRIGGER AS $$
DECLARE
  source_component reaction_components%ROWTYPE;
BEGIN
  SELECT * INTO source_component
  FROM reaction_components
  WHERE id = NEW.component_id;

  IF NOT FOUND
    OR source_component.project_id <> NEW.project_id
    OR source_component.reaction_id <> NEW.reaction_id
    OR source_component.smiles <> NEW.raw_smiles THEN
    RAISE EXCEPTION 'Component encoding must preserve its source structure and ownership.';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER component_structure_encodings_source_guard
BEFORE INSERT ON component_structure_encodings
FOR EACH ROW EXECUTE FUNCTION enforce_component_encoding_source();

CREATE OR REPLACE FUNCTION enforce_reaction_encoding_source()
RETURNS TRIGGER AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM reaction_records
    WHERE id = NEW.reaction_id
      AND project_id = NEW.project_id
  ) THEN
    RAISE EXCEPTION 'Reaction encoding must belong to its source reaction and project.';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER reaction_structure_encodings_source_guard
BEFORE INSERT ON reaction_structure_encodings
FOR EACH ROW EXECUTE FUNCTION enforce_reaction_encoding_source();

CREATE TRIGGER component_structure_encodings_append_only
BEFORE UPDATE OR DELETE ON component_structure_encodings
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER reaction_structure_encodings_append_only
BEFORE UPDATE OR DELETE ON reaction_structure_encodings
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
