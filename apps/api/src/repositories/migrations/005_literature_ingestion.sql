CREATE TABLE literature_documents (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  doi TEXT NOT NULL DEFAULT '',
  original_filename TEXT NOT NULL,
  storage_path TEXT NOT NULL UNIQUE,
  sha256 TEXT NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  file_size BIGINT NOT NULL CHECK (file_size > 0),
  mime_type TEXT NOT NULL DEFAULT 'application/pdf'
    CHECK (mime_type = 'application/pdf'),
  status TEXT NOT NULL DEFAULT 'processing'
    CHECK (status IN ('processing', 'ready', 'ocr-required', 'failed')),
  page_count INTEGER CHECK (page_count IS NULL OR page_count > 0),
  extracted_page_count INTEGER NOT NULL DEFAULT 0 CHECK (extracted_page_count >= 0),
  error_message TEXT NOT NULL DEFAULT '',
  parser_version TEXT NOT NULL DEFAULT '',
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  parsed_at TIMESTAMPTZ,
  created_by TEXT NOT NULL DEFAULT 'researcher',
  UNIQUE (project_id, sha256),
  UNIQUE (project_id, id)
);

CREATE TABLE literature_pages (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL,
  page_number INTEGER NOT NULL CHECK (page_number > 0),
  printed_page_label TEXT NOT NULL DEFAULT '',
  text_content TEXT NOT NULL DEFAULT '',
  text_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  character_count INTEGER NOT NULL DEFAULT 0 CHECK (character_count >= 0),
  search_vector TSVECTOR GENERATED ALWAYS AS (
    to_tsvector('english', COALESCE(text_content, ''))
  ) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (document_id, page_number),
  UNIQUE (project_id, document_id, page_number),
  FOREIGN KEY (project_id, document_id)
    REFERENCES literature_documents(project_id, id) ON DELETE CASCADE
);

CREATE TABLE literature_evidence_spans (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL,
  page_number INTEGER NOT NULL CHECK (page_number > 0),
  evidence_id TEXT NOT NULL,
  quoted_text TEXT NOT NULL,
  context_text TEXT NOT NULL DEFAULT '',
  locator_label TEXT NOT NULL,
  bounding_boxes JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by TEXT NOT NULL DEFAULT 'researcher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (evidence_id),
  FOREIGN KEY (project_id, document_id, page_number)
    REFERENCES literature_pages(project_id, document_id, page_number),
  FOREIGN KEY (project_id, evidence_id)
    REFERENCES evidence_records(project_id, id)
);

CREATE INDEX literature_documents_project_status_idx
  ON literature_documents (project_id, status, uploaded_at DESC);
CREATE INDEX literature_pages_search_idx
  ON literature_pages USING GIN (search_vector);
CREATE INDEX literature_pages_project_document_idx
  ON literature_pages (project_id, document_id, page_number);
CREATE INDEX literature_spans_document_page_idx
  ON literature_evidence_spans (document_id, page_number, created_at);

DROP TRIGGER IF EXISTS literature_pages_are_append_only ON literature_pages;
CREATE TRIGGER literature_pages_are_append_only
  BEFORE UPDATE OR DELETE ON literature_pages
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

DROP TRIGGER IF EXISTS literature_evidence_spans_are_append_only ON literature_evidence_spans;
CREATE TRIGGER literature_evidence_spans_are_append_only
  BEFORE UPDATE OR DELETE ON literature_evidence_spans
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
