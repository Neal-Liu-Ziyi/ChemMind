CREATE TABLE agent_online_literature_acquisitions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  search_id TEXT NOT NULL REFERENCES agent_online_literature_searches(id) ON DELETE CASCADE,
  candidate_id TEXT NOT NULL UNIQUE REFERENCES agent_online_literature_candidates(id) ON DELETE CASCADE,
  candidate_decision_id TEXT NOT NULL UNIQUE REFERENCES agent_online_literature_candidate_decisions(id) ON DELETE RESTRICT,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  literature_document_id TEXT NOT NULL REFERENCES literature_documents(id) ON DELETE RESTRICT,
  adapter_version TEXT NOT NULL,
  candidate_hash TEXT NOT NULL,
  source_url_hash TEXT NOT NULL,
  license TEXT NOT NULL,
  content_version TEXT,
  byte_count INTEGER NOT NULL CHECK (byte_count > 0 AND byte_count <= 26214400),
  content_sha256 TEXT NOT NULL,
  receipt JSONB NOT NULL CHECK (jsonb_typeof(receipt) = 'object'),
  receipt_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status = 'ingested'),
  evidence_written BOOLEAN NOT NULL CHECK (NOT evidence_written),
  formal_record_write BOOLEAN NOT NULL CHECK (NOT formal_record_write),
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher' CHECK (created_by = 'researcher'),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (char_length(idempotency_key) BETWEEN 1 AND 240),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_online_literature_acquisitions_are_append_only
  BEFORE UPDATE OR DELETE ON agent_online_literature_acquisitions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_online_literature_acquisitions_run_idx
  ON agent_online_literature_acquisitions (run_id, sequence);
