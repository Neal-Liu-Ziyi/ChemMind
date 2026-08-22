ALTER TABLE reaction_records
  ADD COLUMN supersedes_reaction_id TEXT,
  ADD COLUMN revision_number INTEGER NOT NULL DEFAULT 1 CHECK (revision_number > 0),
  ADD CONSTRAINT reaction_revision_source_fk
    FOREIGN KEY (project_id, supersedes_reaction_id)
    REFERENCES reaction_records(project_id, id);

CREATE UNIQUE INDEX reaction_records_single_revision_idx
  ON reaction_records (supersedes_reaction_id)
  WHERE supersedes_reaction_id IS NOT NULL;

CREATE OR REPLACE FUNCTION enforce_reaction_revision()
RETURNS TRIGGER AS $$
DECLARE
  source_revision reaction_records%ROWTYPE;
BEGIN
  IF NEW.supersedes_reaction_id IS NULL THEN
    IF NEW.revision_number <> 1 THEN
      RAISE EXCEPTION 'A new Reaction must start at revision 1.';
    END IF;
    RETURN NEW;
  END IF;

  SELECT * INTO source_revision
  FROM reaction_records
  WHERE project_id = NEW.project_id
    AND id = NEW.supersedes_reaction_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A Reaction revision must reference an existing record in the same project.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM reaction_records
    WHERE supersedes_reaction_id = source_revision.id
  ) THEN
    RAISE EXCEPTION 'This Reaction has already been revised.';
  END IF;

  IF NEW.revision_number <> source_revision.revision_number + 1 THEN
    RAISE EXCEPTION 'Reaction revision numbers must be consecutive.';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER reaction_revision_guard
BEFORE INSERT ON reaction_records
FOR EACH ROW EXECUTE FUNCTION enforce_reaction_revision();
