DROP TRIGGER IF EXISTS literature_pages_are_append_only ON literature_pages;
DROP TRIGGER IF EXISTS literature_evidence_spans_are_append_only ON literature_evidence_spans;

ALTER TABLE literature_documents
  ADD COLUMN program_id TEXT;

UPDATE literature_documents document
SET program_id = project.program_id
FROM projects project
WHERE project.id = document.project_id;

ALTER TABLE literature_documents
  ALTER COLUMN program_id SET NOT NULL,
  ADD CONSTRAINT literature_documents_program_id_fkey
    FOREIGN KEY (program_id) REFERENCES research_programs(id);

ALTER TABLE literature_pages
  ADD COLUMN program_id TEXT;

UPDATE literature_pages page
SET program_id = document.program_id
FROM literature_documents document
WHERE document.id = page.document_id;

ALTER TABLE literature_pages
  ALTER COLUMN program_id SET NOT NULL;

ALTER TABLE literature_evidence_spans
  ADD COLUMN program_id TEXT;

UPDATE literature_evidence_spans span
SET program_id = document.program_id
FROM literature_documents document
WHERE document.id = span.document_id;

ALTER TABLE literature_evidence_spans
  ALTER COLUMN program_id SET NOT NULL;

ALTER TABLE literature_evidence_spans
  DROP CONSTRAINT IF EXISTS literature_evidence_spans_project_id_document_id_page_number_fkey,
  DROP CONSTRAINT IF EXISTS literature_evidence_spans_project_id_document_id_page_numb_fkey;

ALTER TABLE literature_pages
  DROP CONSTRAINT IF EXISTS literature_pages_project_id_document_id_fkey,
  DROP CONSTRAINT IF EXISTS literature_pages_project_id_fkey,
  DROP CONSTRAINT IF EXISTS literature_pages_project_id_document_id_page_number_key;

ALTER TABLE literature_documents
  DROP CONSTRAINT IF EXISTS literature_documents_project_id_fkey,
  DROP CONSTRAINT IF EXISTS literature_documents_project_id_sha256_key,
  DROP CONSTRAINT IF EXISTS literature_documents_project_id_id_key;

CREATE TEMP TABLE literature_document_merge ON COMMIT DROP AS
SELECT duplicate_id, canonical_id
FROM (
  SELECT
    id AS duplicate_id,
    FIRST_VALUE(id) OVER (
      PARTITION BY program_id, sha256
      ORDER BY uploaded_at, id
    ) AS canonical_id
  FROM literature_documents
) ranked
WHERE duplicate_id <> canonical_id;

UPDATE literature_evidence_spans span
SET document_id = merge.canonical_id
FROM literature_document_merge merge
WHERE span.document_id = merge.duplicate_id;

CREATE TABLE project_literature_links (
  program_id TEXT NOT NULL REFERENCES research_programs(id),
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES literature_documents(id) ON DELETE CASCADE,
  linked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  linked_by TEXT NOT NULL DEFAULT 'researcher',
  is_origin BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (project_id, document_id)
);

INSERT INTO project_literature_links (
  program_id, project_id, document_id, linked_at, linked_by, is_origin
)
SELECT
  document.program_id,
  document.project_id,
  COALESCE(merge.canonical_id, document.id),
  document.uploaded_at,
  document.created_by,
  TRUE
FROM literature_documents document
LEFT JOIN literature_document_merge merge ON merge.duplicate_id = document.id
ON CONFLICT (project_id, document_id) DO UPDATE
SET is_origin = project_literature_links.is_origin OR EXCLUDED.is_origin;

DELETE FROM literature_documents document
USING literature_document_merge merge
WHERE document.id = merge.duplicate_id;

ALTER TABLE literature_documents
  RENAME COLUMN project_id TO uploaded_by_project_id;

ALTER TABLE literature_documents
  ALTER COLUMN uploaded_by_project_id DROP NOT NULL,
  ADD CONSTRAINT literature_documents_uploaded_by_project_id_fkey
    FOREIGN KEY (uploaded_by_project_id) REFERENCES projects(id) ON DELETE SET NULL,
  ADD CONSTRAINT literature_documents_program_sha256_key UNIQUE (program_id, sha256),
  ADD CONSTRAINT literature_documents_program_id_id_key UNIQUE (program_id, id);

ALTER TABLE literature_pages
  RENAME COLUMN project_id TO uploaded_by_project_id;

ALTER TABLE literature_pages
  ALTER COLUMN uploaded_by_project_id DROP NOT NULL,
  ADD CONSTRAINT literature_pages_program_id_fkey
    FOREIGN KEY (program_id) REFERENCES research_programs(id),
  ADD CONSTRAINT literature_pages_document_id_fkey
    FOREIGN KEY (document_id) REFERENCES literature_documents(id) ON DELETE CASCADE;

ALTER TABLE literature_evidence_spans
  ADD CONSTRAINT literature_evidence_spans_program_id_fkey
    FOREIGN KEY (program_id) REFERENCES research_programs(id),
  ADD CONSTRAINT literature_evidence_spans_document_page_fkey
    FOREIGN KEY (document_id, page_number)
    REFERENCES literature_pages(document_id, page_number);

ALTER TABLE projects
  ADD CONSTRAINT projects_program_id_id_key UNIQUE (program_id, id);

ALTER TABLE project_literature_links
  ADD CONSTRAINT project_literature_links_program_project_fkey
    FOREIGN KEY (program_id, project_id)
    REFERENCES projects(program_id, id) ON DELETE CASCADE,
  ADD CONSTRAINT project_literature_links_program_document_fkey
    FOREIGN KEY (program_id, document_id)
    REFERENCES literature_documents(program_id, id) ON DELETE CASCADE;

DROP INDEX IF EXISTS literature_documents_project_status_idx;
DROP INDEX IF EXISTS literature_documents_project_lifecycle_idx;
DROP INDEX IF EXISTS literature_pages_project_document_idx;

CREATE INDEX literature_documents_program_status_idx
  ON literature_documents (program_id, status, uploaded_at DESC);
CREATE INDEX literature_documents_program_lifecycle_idx
  ON literature_documents (program_id, lifecycle_status, uploaded_at DESC);
CREATE INDEX literature_pages_program_document_idx
  ON literature_pages (program_id, document_id, page_number);
CREATE INDEX project_literature_links_document_idx
  ON project_literature_links (document_id, project_id);

CREATE TRIGGER literature_pages_are_append_only
  BEFORE UPDATE OR DELETE ON literature_pages
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER literature_evidence_spans_are_append_only
  BEFORE UPDATE OR DELETE ON literature_evidence_spans
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
