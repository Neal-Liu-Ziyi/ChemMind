ALTER TABLE landscape_claims
  ADD COLUMN current_version INTEGER NOT NULL DEFAULT 1 CHECK (current_version > 0),
  ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

UPDATE landscape_claims
SET updated_at = created_at;

CREATE TABLE landscape_claim_versions (
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES research_programs(id),
  claim_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  claim_type TEXT NOT NULL CHECK (claim_type IN (
    'theme', 'known-result', 'competing-approach', 'conflict', 'gap', 'constraint'
  )),
  title TEXT NOT NULL,
  statement TEXT NOT NULL,
  change_reason TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'researcher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (claim_id, version),
  FOREIGN KEY (program_id, claim_id)
    REFERENCES landscape_claims(program_id, id)
);

INSERT INTO landscape_claim_versions (
  id, program_id, claim_id, version, claim_type, title, statement,
  change_reason, created_by, created_at
)
SELECT
  'LCV-' || md5(id), program_id, id, 1, claim_type, title, statement,
  'Initial Landscape claim.', created_by, created_at
FROM landscape_claims;

ALTER TABLE research_opportunities
  ADD COLUMN source_claim_title_snapshot TEXT,
  ADD COLUMN source_claim_statement_snapshot TEXT,
  ADD COLUMN current_version INTEGER NOT NULL DEFAULT 1 CHECK (current_version > 0);

UPDATE research_opportunities opportunity
SET source_claim_title_snapshot = claim.title,
    source_claim_statement_snapshot = claim.statement
FROM landscape_claims claim
WHERE claim.id = opportunity.source_claim_id;

ALTER TABLE research_opportunities
  ALTER COLUMN source_claim_title_snapshot SET NOT NULL,
  ALTER COLUMN source_claim_statement_snapshot SET NOT NULL;

CREATE TABLE research_opportunity_versions (
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES research_programs(id),
  opportunity_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  title TEXT NOT NULL,
  research_question TEXT NOT NULL,
  rationale TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN (
    'draft', 'under-review', 'prioritized', 'promoted-to-project', 'closed'
  )),
  change_reason TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'researcher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (opportunity_id, version),
  FOREIGN KEY (program_id, opportunity_id)
    REFERENCES research_opportunities(program_id, id)
);

INSERT INTO research_opportunity_versions (
  id, program_id, opportunity_id, version, title, research_question,
  rationale, status, change_reason, created_by, created_at
)
SELECT
  'OPV-' || md5(id), program_id, id, 1, title, research_question,
  rationale, status, 'Initial Opportunity draft.', created_by, created_at
FROM research_opportunities;

CREATE OR REPLACE FUNCTION prevent_ledger_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('auto_r.allow_ledger_reset', TRUE) = 'on' THEN
    RETURN OLD;
  END IF;

  IF TG_OP = 'DELETE'
     AND current_setting('auto_r.allow_unreferenced_evidence_delete', TRUE) = 'on'
     AND TG_TABLE_NAME IN ('evidence_records', 'literature_evidence_spans') THEN
    RETURN OLD;
  END IF;

  IF TG_OP = 'DELETE'
     AND current_setting('auto_r.allow_unused_landscape_delete', TRUE) = 'on'
     AND TG_TABLE_NAME IN ('landscape_claim_evidence_links', 'landscape_claim_versions') THEN
    RETURN OLD;
  END IF;

  IF TG_OP = 'DELETE'
     AND current_setting('auto_r.allow_draft_opportunity_delete', TRUE) = 'on'
     AND TG_TABLE_NAME IN (
       'opportunity_evidence_links', 'opportunity_status_events',
       'research_opportunity_versions'
     ) THEN
    RETURN OLD;
  END IF;

  RAISE EXCEPTION '% records are append-only', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER landscape_claim_versions_are_append_only
  BEFORE UPDATE OR DELETE ON landscape_claim_versions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER research_opportunity_versions_are_append_only
  BEFORE UPDATE OR DELETE ON research_opportunity_versions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX landscape_claim_versions_claim_idx
  ON landscape_claim_versions (claim_id, version DESC);

CREATE INDEX research_opportunity_versions_opportunity_idx
  ON research_opportunity_versions (opportunity_id, version DESC);
