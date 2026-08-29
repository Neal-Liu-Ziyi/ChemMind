CREATE TABLE agent_retrieval_fusion_verifications (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  fusion_audit_id TEXT NOT NULL REFERENCES agent_retrieval_fusion_audits(id) ON DELETE CASCADE,
  verifier_version TEXT NOT NULL,
  classification TEXT NOT NULL CHECK (classification IN ('correct', 'insufficient-evidence', 'unsafe-invalid')),
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  findings JSONB NOT NULL CHECK (jsonb_typeof(findings) = 'array'),
  source_coverage NUMERIC(5,4) NOT NULL CHECK (source_coverage >= 0 AND source_coverage <= 1),
  expected_channels JSONB NOT NULL CHECK (jsonb_typeof(expected_channels) = 'array'),
  observed_channels JSONB NOT NULL CHECK (jsonb_typeof(observed_channels) = 'array'),
  missing_channels JSONB NOT NULL CHECK (jsonb_typeof(missing_channels) = 'array'),
  recommended_route TEXT NOT NULL,
  verification_hash TEXT NOT NULL,
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (fusion_audit_id, idempotency_key)
);

CREATE TRIGGER agent_retrieval_fusion_verifications_are_append_only
  BEFORE UPDATE OR DELETE ON agent_retrieval_fusion_verifications
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_retrieval_fusion_verifications_run_idx
  ON agent_retrieval_fusion_verifications (run_id, sequence);
