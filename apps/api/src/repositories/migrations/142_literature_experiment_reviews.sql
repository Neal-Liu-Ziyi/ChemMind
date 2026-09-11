CREATE TABLE literature_experiment_reviews (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES literature_documents(id) ON DELETE CASCADE,
  chunk_set_id TEXT NOT NULL REFERENCES literature_chunk_sets(id) ON DELETE CASCADE,
  entry_id TEXT NOT NULL,
  source_fingerprint TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  action TEXT NOT NULL CHECK (action IN ('correct','retract','restore')),
  payload JSONB NOT NULL,
  reason TEXT NOT NULL,
  actor TEXT NOT NULL DEFAULT 'researcher',
  request_id TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(project_id,chunk_set_id,entry_id,source_fingerprint,version),
  UNIQUE(project_id,request_id)
);
CREATE INDEX literature_experiment_review_document ON literature_experiment_reviews(project_id,document_id);
CREATE FUNCTION protect_literature_experiment_review() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' AND pg_trigger_depth()>1 THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Literature experiment reviews are append-only';
END; $$;
CREATE TRIGGER literature_experiment_review_append_only BEFORE UPDATE OR DELETE ON literature_experiment_reviews
FOR EACH ROW EXECUTE FUNCTION protect_literature_experiment_review();
