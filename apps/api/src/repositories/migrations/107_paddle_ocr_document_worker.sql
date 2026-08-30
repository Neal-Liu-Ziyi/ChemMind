CREATE TABLE literature_ocr_runs (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES research_programs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES literature_documents(id) ON DELETE CASCADE,
  document_sha256 TEXT NOT NULL,
  profile JSONB NOT NULL CHECK (jsonb_typeof(profile) = 'object'),
  profile_hash TEXT NOT NULL,
  model_digest TEXT NOT NULL,
  runtime_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('passed', 'limited', 'failed')),
  page_count INTEGER NOT NULL CHECK (page_count BETWEEN 0 AND 500),
  total_characters INTEGER NOT NULL CHECK (total_characters >= 0),
  result_hash TEXT NOT NULL,
  evaluation_only BOOLEAN NOT NULL DEFAULT FALSE,
  error_code TEXT,
  duration_ms INTEGER CHECK (duration_ms IS NULL OR duration_ms >= 0),
  sandbox_id TEXT,
  isolation_type TEXT,
  created_by TEXT NOT NULL DEFAULT 'paddle-ocr-document-worker' CHECK (created_by = 'paddle-ocr-document-worker'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE literature_ocr_pages (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  ocr_run_id TEXT NOT NULL REFERENCES literature_ocr_runs(id) ON DELETE CASCADE,
  program_id TEXT NOT NULL REFERENCES research_programs(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES literature_documents(id) ON DELETE CASCADE,
  page_number INTEGER NOT NULL CHECK (page_number > 0),
  text_content TEXT NOT NULL,
  text_items JSONB NOT NULL CHECK (jsonb_typeof(text_items) = 'array'),
  character_count INTEGER NOT NULL CHECK (character_count >= 0),
  mean_confidence NUMERIC(8, 7) NOT NULL CHECK (mean_confidence BETWEEN 0 AND 1),
  minimum_confidence NUMERIC(8, 7) NOT NULL CHECK (minimum_confidence BETWEEN 0 AND 1),
  page_image_hash TEXT NOT NULL,
  coordinate_space TEXT NOT NULL DEFAULT 'paddle-input-pixels' CHECK (coordinate_space = 'paddle-input-pixels'),
  search_vector TSVECTOR GENERATED ALWAYS AS (to_tsvector('english', COALESCE(text_content, ''))) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (ocr_run_id, page_number)
);

CREATE TABLE literature_ocr_verifications (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  ocr_run_id TEXT NOT NULL UNIQUE REFERENCES literature_ocr_runs(id) ON DELETE CASCADE,
  verifier_version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('passed', 'limited', 'failed')),
  classification TEXT NOT NULL CHECK (classification IN ('correct', 'limited', 'unsafe-invalid')),
  findings JSONB NOT NULL CHECK (jsonb_typeof(findings) = 'array'),
  gates JSONB NOT NULL CHECK (jsonb_typeof(gates) = 'object'),
  verification_hash TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'verifier-auditor' CHECK (created_by = 'verifier-auditor'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE literature_ocr_source_decisions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  ocr_run_id TEXT NOT NULL UNIQUE REFERENCES literature_ocr_runs(id) ON DELETE RESTRICT,
  verification_id TEXT NOT NULL UNIQUE REFERENCES literature_ocr_verifications(id) ON DELETE RESTRICT,
  document_id TEXT NOT NULL REFERENCES literature_documents(id) ON DELETE RESTRICT,
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected')),
  expected_result_hash TEXT NOT NULL,
  expected_verification_hash TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  decision_hash TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'researcher' CHECK (created_by = 'researcher'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE literature_ocr_evaluation_cases (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 240),
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
  document_id TEXT NOT NULL REFERENCES literature_documents(id) ON DELETE RESTRICT,
  document_sha256 TEXT NOT NULL,
  expected_page_count INTEGER NOT NULL CHECK (expected_page_count BETWEEN 1 AND 500),
  expected_terms JSONB NOT NULL CHECK (jsonb_typeof(expected_terms) = 'array'),
  split TEXT NOT NULL DEFAULT 'held-out' CHECK (split = 'held-out'),
  case_hash TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE literature_ocr_evaluation_runs (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES literature_ocr_evaluation_cases(id) ON DELETE RESTRICT,
  ocr_run_id TEXT NOT NULL UNIQUE REFERENCES literature_ocr_runs(id) ON DELETE RESTRICT,
  verification_id TEXT NOT NULL REFERENCES literature_ocr_verifications(id) ON DELETE RESTRICT,
  profile_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('passed', 'limited', 'failed')),
  metrics JSONB NOT NULL CHECK (jsonb_typeof(metrics) = 'object'),
  gates JSONB NOT NULL CHECK (jsonb_typeof(gates) = 'object'),
  evaluation_hash TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'ocr-evaluator' CHECK (created_by = 'ocr-evaluator'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE literature_ocr_evaluation_sets (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  evaluation_run_ids JSONB NOT NULL CHECK (jsonb_typeof(evaluation_run_ids) = 'array' AND jsonb_array_length(evaluation_run_ids) >= 2),
  profile_hash TEXT NOT NULL,
  model_digest TEXT NOT NULL,
  runtime_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('passed', 'limited', 'failed')),
  metrics JSONB NOT NULL CHECK (jsonb_typeof(metrics) = 'object'),
  gates JSONB NOT NULL CHECK (jsonb_typeof(gates) = 'object'),
  set_hash TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE literature_ocr_deployment_decisions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  evaluation_set_id TEXT NOT NULL REFERENCES literature_ocr_evaluation_sets(id) ON DELETE RESTRICT,
  profile_hash TEXT NOT NULL,
  model_digest TEXT NOT NULL,
  runtime_hash TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('activate', 'deactivate')),
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  decision_hash TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'researcher' CHECK (created_by = 'researcher'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER literature_ocr_runs_are_append_only BEFORE UPDATE OR DELETE ON literature_ocr_runs FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER literature_ocr_pages_are_append_only BEFORE UPDATE OR DELETE ON literature_ocr_pages FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER literature_ocr_verifications_are_append_only BEFORE UPDATE OR DELETE ON literature_ocr_verifications FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER literature_ocr_source_decisions_are_append_only BEFORE UPDATE OR DELETE ON literature_ocr_source_decisions FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER literature_ocr_evaluation_cases_are_append_only BEFORE UPDATE OR DELETE ON literature_ocr_evaluation_cases FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER literature_ocr_evaluation_runs_are_append_only BEFORE UPDATE OR DELETE ON literature_ocr_evaluation_runs FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER literature_ocr_evaluation_sets_are_append_only BEFORE UPDATE OR DELETE ON literature_ocr_evaluation_sets FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER literature_ocr_deployment_decisions_are_append_only BEFORE UPDATE OR DELETE ON literature_ocr_deployment_decisions FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX literature_ocr_runs_document_idx ON literature_ocr_runs (document_id, sequence);
CREATE INDEX literature_ocr_pages_document_idx ON literature_ocr_pages (document_id, page_number);
CREATE INDEX literature_ocr_pages_search_idx ON literature_ocr_pages USING GIN (search_vector);
CREATE INDEX literature_ocr_evaluation_runs_profile_idx ON literature_ocr_evaluation_runs (profile_hash, sequence);

CREATE VIEW active_literature_ocr_pages AS
WITH latest_deployment AS (
  SELECT * FROM literature_ocr_deployment_decisions ORDER BY sequence DESC LIMIT 1
), approved_runs AS (
  SELECT run.id AS ocr_run_id, run.document_id, verification.id AS verification_id,
    decision.id AS source_decision_id, run.profile_hash, run.model_digest,
    run.runtime_hash, run.result_hash
  FROM literature_ocr_runs run
  JOIN literature_ocr_verifications verification
    ON verification.ocr_run_id = run.id AND verification.status = 'passed'
  JOIN literature_ocr_source_decisions decision
    ON decision.ocr_run_id = run.id AND decision.decision = 'approved'
  JOIN latest_deployment deployment
    ON deployment.action = 'activate'
   AND deployment.profile_hash = run.profile_hash
   AND deployment.model_digest = run.model_digest
   AND deployment.runtime_hash = run.runtime_hash
  WHERE run.evaluation_only = FALSE
), ranked_pages AS (
  SELECT page.*, approved.verification_id,
    approved.source_decision_id, approved.profile_hash, approved.model_digest,
    approved.runtime_hash, approved.result_hash,
    ROW_NUMBER() OVER (PARTITION BY page.document_id, page.page_number ORDER BY page.sequence DESC) AS active_rank
  FROM literature_ocr_pages page
  JOIN approved_runs approved ON approved.ocr_run_id = page.ocr_run_id
)
SELECT * FROM ranked_pages WHERE active_rank = 1;
