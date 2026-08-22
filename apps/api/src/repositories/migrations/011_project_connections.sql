CREATE TABLE project_relations (
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES research_programs(id),
  left_project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  right_project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  relation_kind TEXT NOT NULL CHECK (relation_kind IN ('parent-child', 'follow-up', 'parallel')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended')),
  created_by TEXT NOT NULL DEFAULT 'researcher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_by TEXT,
  ended_at TIMESTAMPTZ,
  end_reason TEXT NOT NULL DEFAULT '',
  CHECK (left_project_id <> right_project_id),
  CHECK (
    (status = 'active' AND ended_at IS NULL AND ended_by IS NULL)
    OR (status = 'ended' AND ended_at IS NOT NULL AND ended_by IS NOT NULL)
  )
);

CREATE UNIQUE INDEX project_relations_active_pair_idx
  ON project_relations (
    program_id,
    LEAST(left_project_id, right_project_id),
    GREATEST(left_project_id, right_project_id)
  )
  WHERE status = 'active';

CREATE INDEX project_relations_left_idx
  ON project_relations (left_project_id, status, created_at DESC);
CREATE INDEX project_relations_right_idx
  ON project_relations (right_project_id, status, created_at DESC);

CREATE TABLE project_inherited_records (
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES research_programs(id),
  relation_id TEXT NOT NULL REFERENCES project_relations(id),
  source_project_id TEXT NOT NULL REFERENCES projects(id),
  target_project_id TEXT NOT NULL REFERENCES projects(id),
  record_type TEXT NOT NULL CHECK (record_type IN ('evidence', 'hypothesis', 'reaction')),
  record_id TEXT NOT NULL,
  source_version INTEGER CHECK (source_version IS NULL OR source_version > 0),
  rationale TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'researcher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (source_project_id <> target_project_id),
  CHECK (
    (record_type = 'hypothesis' AND source_version IS NOT NULL)
    OR (record_type <> 'hypothesis' AND source_version IS NULL)
  ),
  UNIQUE (target_project_id, record_type, record_id)
);

CREATE INDEX project_inherited_records_target_idx
  ON project_inherited_records (target_project_id, record_type, created_at DESC);
CREATE INDEX project_inherited_records_source_idx
  ON project_inherited_records (source_project_id, record_type, created_at DESC);

CREATE TABLE program_knowledge_returns (
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES research_programs(id),
  project_id TEXT NOT NULL REFERENCES projects(id),
  evidence_id TEXT NOT NULL REFERENCES evidence_records(id),
  target_type TEXT NOT NULL CHECK (target_type IN ('program', 'landscape-claim', 'opportunity')),
  target_id TEXT,
  action TEXT NOT NULL CHECK (action IN ('none', 'retire-claim', 'close-opportunity')),
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'researcher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (evidence_id),
  CHECK (
    (target_type = 'program' AND target_id IS NULL AND action = 'none')
    OR (target_type = 'landscape-claim' AND target_id IS NOT NULL AND action IN ('none', 'retire-claim'))
    OR (target_type = 'opportunity' AND target_id IS NOT NULL AND action IN ('none', 'close-opportunity'))
  )
);

CREATE INDEX program_knowledge_returns_program_idx
  ON program_knowledge_returns (program_id, created_at DESC);
CREATE INDEX program_knowledge_returns_project_idx
  ON program_knowledge_returns (project_id, created_at DESC);

CREATE OR REPLACE FUNCTION enforce_project_relation_program()
RETURNS TRIGGER AS $$
DECLARE
  left_program TEXT;
  right_program TEXT;
BEGIN
  SELECT program_id INTO left_program FROM projects WHERE id = NEW.left_project_id;
  SELECT program_id INTO right_program FROM projects WHERE id = NEW.right_project_id;
  IF left_program IS NULL OR right_program IS NULL
     OR left_program <> NEW.program_id OR right_program <> NEW.program_id THEN
    RAISE EXCEPTION 'Related projects must belong to the same research program';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER project_relations_program_guard
  BEFORE INSERT OR UPDATE ON project_relations
  FOR EACH ROW EXECUTE FUNCTION enforce_project_relation_program();

CREATE OR REPLACE FUNCTION enforce_project_relation_lifecycle()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.status = 'ended' THEN
    RAISE EXCEPTION 'Ended Project relationships are immutable';
  END IF;
  IF OLD.program_id <> NEW.program_id
     OR OLD.left_project_id <> NEW.left_project_id
     OR OLD.right_project_id <> NEW.right_project_id
     OR OLD.relation_kind <> NEW.relation_kind
     OR OLD.created_by <> NEW.created_by
     OR OLD.created_at <> NEW.created_at THEN
    RAISE EXCEPTION 'Project relationship identity and provenance are immutable';
  END IF;
  IF NEW.status <> 'ended' OR NEW.ended_at IS NULL OR NEW.ended_by IS NULL THEN
    RAISE EXCEPTION 'An active Project relationship can only transition to ended';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER project_relations_lifecycle_guard
  BEFORE UPDATE ON project_relations
  FOR EACH ROW EXECUTE FUNCTION enforce_project_relation_lifecycle();

CREATE OR REPLACE FUNCTION enforce_inherited_record_reference()
RETURNS TRIGGER AS $$
DECLARE
  source_program TEXT;
  target_program TEXT;
  relation_matches BOOLEAN;
  record_matches BOOLEAN := FALSE;
BEGIN
  SELECT program_id INTO source_program FROM projects WHERE id = NEW.source_project_id;
  SELECT program_id INTO target_program FROM projects WHERE id = NEW.target_project_id;
  IF source_program IS NULL OR target_program IS NULL
     OR source_program <> NEW.program_id OR target_program <> NEW.program_id THEN
    RAISE EXCEPTION 'Inherited records must remain inside one research program';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM project_relations relation
    WHERE relation.id = NEW.relation_id
      AND relation.program_id = NEW.program_id
      AND (
        (relation.left_project_id = NEW.source_project_id AND relation.right_project_id = NEW.target_project_id)
        OR (relation.right_project_id = NEW.source_project_id AND relation.left_project_id = NEW.target_project_id)
      )
  ) INTO relation_matches;
  IF NOT relation_matches THEN
    RAISE EXCEPTION 'Inherited records require a relationship between the source and target projects';
  END IF;

  IF NEW.record_type = 'evidence' THEN
    SELECT EXISTS (
      SELECT 1 FROM evidence_records
      WHERE id = NEW.record_id AND project_id = NEW.source_project_id
    ) INTO record_matches;
  ELSIF NEW.record_type = 'hypothesis' THEN
    SELECT EXISTS (
      SELECT 1 FROM hypothesis_versions
      WHERE hypothesis_id = NEW.record_id
        AND project_id = NEW.source_project_id
        AND version = NEW.source_version
    ) INTO record_matches;
  ELSIF NEW.record_type = 'reaction' THEN
    SELECT EXISTS (
      SELECT 1 FROM reaction_records
      WHERE id = NEW.record_id AND project_id = NEW.source_project_id
    ) INTO record_matches;
  END IF;
  IF NOT record_matches THEN
    RAISE EXCEPTION 'Inherited source record was not found in the selected project';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER project_inherited_records_reference_guard
  BEFORE INSERT ON project_inherited_records
  FOR EACH ROW EXECUTE FUNCTION enforce_inherited_record_reference();

CREATE OR REPLACE FUNCTION enforce_program_knowledge_return()
RETURNS TRIGGER AS $$
DECLARE
  evidence_project TEXT;
  evidence_program TEXT;
  evidence_basis_value TEXT;
  evidence_type_value TEXT;
  target_program TEXT;
BEGIN
  SELECT evidence.project_id, project.program_id, evidence.evidence_basis, evidence.type
  INTO evidence_project, evidence_program, evidence_basis_value, evidence_type_value
  FROM evidence_records evidence
  JOIN projects project ON project.id = evidence.project_id
  WHERE evidence.id = NEW.evidence_id;

  IF evidence_project IS NULL OR evidence_project <> NEW.project_id OR evidence_program <> NEW.program_id THEN
    RAISE EXCEPTION 'Knowledge return Evidence must belong to the selected project and Program';
  END IF;
  IF evidence_basis_value <> 'observed' OR evidence_type_value = 'literature' THEN
    RAISE EXCEPTION 'Knowledge returns require observed non-literature Evidence';
  END IF;

  IF NEW.target_type = 'landscape-claim' THEN
    SELECT program_id INTO target_program FROM landscape_claims WHERE id = NEW.target_id;
  ELSIF NEW.target_type = 'opportunity' THEN
    SELECT program_id INTO target_program FROM research_opportunities WHERE id = NEW.target_id;
  ELSE
    target_program := NEW.program_id;
  END IF;
  IF target_program IS NULL OR target_program <> NEW.program_id THEN
    RAISE EXCEPTION 'Knowledge return target must belong to the same research program';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER program_knowledge_returns_program_guard
  BEFORE INSERT ON program_knowledge_returns
  FOR EACH ROW EXECUTE FUNCTION enforce_program_knowledge_return();

CREATE TRIGGER project_inherited_records_are_append_only
  BEFORE UPDATE OR DELETE ON project_inherited_records
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER program_knowledge_returns_are_append_only
  BEFORE UPDATE OR DELETE ON program_knowledge_returns
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
