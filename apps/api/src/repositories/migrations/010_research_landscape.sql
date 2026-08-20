CREATE TABLE landscape_claims (
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES research_programs(id),
  claim_type TEXT NOT NULL CHECK (claim_type IN (
    'theme', 'known-result', 'competing-approach', 'conflict', 'gap', 'constraint'
  )),
  title TEXT NOT NULL,
  statement TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retired')),
  created_by TEXT NOT NULL DEFAULT 'researcher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  retired_at TIMESTAMPTZ,
  UNIQUE (program_id, id)
);

CREATE TABLE landscape_claim_evidence_links (
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES research_programs(id),
  claim_id TEXT NOT NULL,
  evidence_id TEXT NOT NULL REFERENCES evidence_records(id),
  relationship TEXT NOT NULL CHECK (relationship IN ('supporting', 'opposing')),
  rationale TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'researcher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (claim_id, evidence_id, relationship),
  FOREIGN KEY (program_id, claim_id)
    REFERENCES landscape_claims(program_id, id)
);

CREATE TABLE research_opportunities (
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES research_programs(id),
  source_claim_id TEXT NOT NULL,
  title TEXT NOT NULL,
  research_question TEXT NOT NULL,
  rationale TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN (
    'draft', 'under-review', 'prioritized', 'promoted-to-project', 'closed'
  )),
  promoted_project_id TEXT REFERENCES projects(id),
  created_by TEXT NOT NULL DEFAULT 'researcher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (program_id, id),
  FOREIGN KEY (program_id, source_claim_id)
    REFERENCES landscape_claims(program_id, id)
);

CREATE TABLE opportunity_evidence_links (
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES research_programs(id),
  opportunity_id TEXT NOT NULL,
  evidence_id TEXT NOT NULL REFERENCES evidence_records(id),
  relationship TEXT NOT NULL CHECK (relationship IN ('supporting', 'opposing')),
  rationale TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (opportunity_id, evidence_id, relationship),
  FOREIGN KEY (program_id, opportunity_id)
    REFERENCES research_opportunities(program_id, id)
);

CREATE TABLE opportunity_status_events (
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES research_programs(id),
  opportunity_id TEXT NOT NULL,
  previous_status TEXT,
  status TEXT NOT NULL CHECK (status IN (
    'draft', 'under-review', 'prioritized', 'promoted-to-project', 'closed'
  )),
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'researcher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (program_id, opportunity_id)
    REFERENCES research_opportunities(program_id, id)
);

CREATE TABLE opportunity_project_promotions (
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES research_programs(id),
  opportunity_id TEXT NOT NULL UNIQUE,
  project_id TEXT NOT NULL UNIQUE REFERENCES projects(id),
  origin_snapshot JSONB NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'researcher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (program_id, opportunity_id)
    REFERENCES research_opportunities(program_id, id)
);

CREATE OR REPLACE FUNCTION enforce_program_evidence_link()
RETURNS TRIGGER AS $$
DECLARE
  evidence_program_id TEXT;
BEGIN
  SELECT project.program_id INTO evidence_program_id
  FROM evidence_records evidence
  JOIN projects project ON project.id = evidence.project_id
  WHERE evidence.id = NEW.evidence_id;

  IF evidence_program_id IS NULL OR evidence_program_id <> NEW.program_id THEN
    RAISE EXCEPTION 'Evidence must belong to the same research program';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER landscape_claim_evidence_program_guard
  BEFORE INSERT OR UPDATE ON landscape_claim_evidence_links
  FOR EACH ROW EXECUTE FUNCTION enforce_program_evidence_link();

CREATE TRIGGER opportunity_evidence_program_guard
  BEFORE INSERT OR UPDATE ON opportunity_evidence_links
  FOR EACH ROW EXECUTE FUNCTION enforce_program_evidence_link();

CREATE TRIGGER landscape_claim_evidence_links_are_append_only
  BEFORE UPDATE OR DELETE ON landscape_claim_evidence_links
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER opportunity_evidence_links_are_append_only
  BEFORE UPDATE OR DELETE ON opportunity_evidence_links
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER opportunity_status_events_are_append_only
  BEFORE UPDATE OR DELETE ON opportunity_status_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER opportunity_project_promotions_are_append_only
  BEFORE UPDATE OR DELETE ON opportunity_project_promotions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX landscape_claims_program_type_idx
  ON landscape_claims (program_id, claim_type, created_at DESC);
CREATE INDEX landscape_claim_evidence_claim_idx
  ON landscape_claim_evidence_links (claim_id, created_at);
CREATE INDEX research_opportunities_program_status_idx
  ON research_opportunities (program_id, status, updated_at DESC);
CREATE INDEX opportunity_status_events_opportunity_idx
  ON opportunity_status_events (opportunity_id, created_at);
