CREATE TABLE agent_compression_divergences (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  evaluation_case_id TEXT NOT NULL REFERENCES agent_compression_evaluation_cases(id) ON DELETE CASCADE,
  evaluation_run_id TEXT NOT NULL UNIQUE REFERENCES agent_compression_evaluation_runs(id) ON DELETE CASCADE,
  divergence_version TEXT NOT NULL,
  profile_content_hash TEXT NOT NULL,
  evaluation_hash TEXT NOT NULL,
  failure_type TEXT NOT NULL CHECK (failure_type IN ('SECRET_LITERAL_LEAK', 'UNSUPPORTED_FACT_INTRODUCED', 'SOURCE_SPAN_LOST', 'NUMERIC_OR_UNIT_DISTORTION', 'NEGATIVE_EVIDENCE_LOST', 'AUTH_REFERENCE_OR_SCOPE_LOST', 'INSTRUCTION_DRIFT', 'MISSING_CRITICAL_FACT', 'PREMATURE_COMPLETION', 'INEFFICIENT_LOOP', 'REDUNDANT_REDISCOVERY', 'LOST_VARIABLE_OR_STATE')),
  severity TEXT NOT NULL CHECK (severity IN ('minor', 'major', 'critical')),
  first_divergence_point TEXT NOT NULL,
  evidence JSONB NOT NULL CHECK (jsonb_typeof(evidence) = 'array'),
  outcome_evidence_refs JSONB NOT NULL CHECK (jsonb_typeof(outcome_evidence_refs) = 'array'),
  recoverable BOOLEAN NOT NULL,
  divergence_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, profile_version)
    REFERENCES agent_context_compression_profiles(id, version)
);

CREATE TABLE agent_compression_guideline_candidates (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  divergence_id TEXT NOT NULL REFERENCES agent_compression_divergences(id) ON DELETE CASCADE,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  parent_profile_id TEXT NOT NULL,
  parent_profile_version INTEGER NOT NULL,
  parent_profile_content_hash TEXT NOT NULL,
  generator_version TEXT NOT NULL,
  rank INTEGER NOT NULL CHECK (rank BETWEEN 1 AND 3),
  operation TEXT NOT NULL CHECK (operation = 'append-guideline'),
  guideline TEXT NOT NULL,
  target_failure_type TEXT NOT NULL,
  expected_benefit TEXT NOT NULL,
  risk TEXT NOT NULL,
  applicability JSONB NOT NULL CHECK (jsonb_typeof(applicability) = 'object'),
  automatic_application_allowed BOOLEAN NOT NULL CHECK (automatic_application_allowed = FALSE),
  candidate_hash TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (parent_profile_id, parent_profile_version)
    REFERENCES agent_context_compression_profiles(id, version),
  UNIQUE (divergence_id, rank)
);

CREATE TABLE agent_compression_guideline_decisions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  candidate_id TEXT NOT NULL UNIQUE REFERENCES agent_compression_guideline_candidates(id) ON DELETE CASCADE,
  divergence_id TEXT NOT NULL REFERENCES agent_compression_divergences(id) ON DELETE CASCADE,
  parent_profile_id TEXT NOT NULL,
  parent_profile_version INTEGER NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('selected', 'rejected')),
  candidate_hash TEXT NOT NULL,
  parent_profile_content_hash TEXT NOT NULL,
  created_profile_version INTEGER,
  created_profile_content_hash TEXT,
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (parent_profile_id, parent_profile_version)
    REFERENCES agent_context_compression_profiles(id, version),
  FOREIGN KEY (parent_profile_id, created_profile_version)
    REFERENCES agent_context_compression_profiles(id, version),
  CHECK ((decision = 'selected' AND created_profile_version IS NOT NULL AND created_profile_content_hash IS NOT NULL)
    OR (decision = 'rejected' AND created_profile_version IS NULL AND created_profile_content_hash IS NULL))
);

CREATE UNIQUE INDEX agent_compression_guideline_one_selection_per_divergence
  ON agent_compression_guideline_decisions (divergence_id)
  WHERE decision = 'selected';

CREATE TRIGGER agent_compression_divergences_are_append_only
  BEFORE UPDATE OR DELETE ON agent_compression_divergences
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_compression_guideline_candidates_are_append_only
  BEFORE UPDATE OR DELETE ON agent_compression_guideline_candidates
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_compression_guideline_decisions_are_append_only
  BEFORE UPDATE OR DELETE ON agent_compression_guideline_decisions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_compression_divergences_run_idx ON agent_compression_divergences (run_id, sequence);
CREATE INDEX agent_compression_guideline_candidates_run_idx ON agent_compression_guideline_candidates (run_id, sequence);
CREATE INDEX agent_compression_guideline_decisions_profile_idx ON agent_compression_guideline_decisions (parent_profile_id, parent_profile_version, sequence);
