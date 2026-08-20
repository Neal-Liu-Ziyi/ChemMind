CREATE TABLE hypotheses (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  statement TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'leading', 'weakened', 'retired')),
  confidence NUMERIC(4, 3) NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  current_version INTEGER NOT NULL DEFAULT 1 CHECK (current_version > 0),
  created_by TEXT NOT NULL DEFAULT 'researcher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, id)
);

ALTER TABLE evidence_records
  ADD CONSTRAINT evidence_project_record_unique UNIQUE (project_id, id);

CREATE TABLE hypothesis_versions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  hypothesis_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  title TEXT NOT NULL,
  statement TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'leading', 'weakened', 'retired')),
  confidence NUMERIC(4, 3) NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  change_reason TEXT NOT NULL,
  change_source TEXT NOT NULL DEFAULT 'researcher',
  created_by TEXT NOT NULL DEFAULT 'researcher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (hypothesis_id, version),
  FOREIGN KEY (project_id, hypothesis_id)
    REFERENCES hypotheses(project_id, id) ON DELETE CASCADE
);

CREATE TABLE hypothesis_evidence_links (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  hypothesis_id TEXT NOT NULL,
  evidence_id TEXT NOT NULL,
  relationship TEXT NOT NULL CHECK (relationship IN ('supporting', 'opposing')),
  rationale TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'researcher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (hypothesis_id, evidence_id),
  FOREIGN KEY (project_id, hypothesis_id)
    REFERENCES hypotheses(project_id, id) ON DELETE CASCADE,
  FOREIGN KEY (project_id, evidence_id)
    REFERENCES evidence_records(project_id, id) ON DELETE CASCADE
);

CREATE INDEX hypotheses_project_status_idx
  ON hypotheses (project_id, status, updated_at DESC);
CREATE INDEX hypothesis_versions_history_idx
  ON hypothesis_versions (hypothesis_id, version DESC);
CREATE INDEX hypothesis_evidence_links_hypothesis_idx
  ON hypothesis_evidence_links (hypothesis_id, relationship, created_at);

INSERT INTO hypotheses (
  id, project_id, title, statement, status, confidence, current_version,
  created_by, created_at, updated_at
)
SELECT
  hypothesis->>'id',
  workspace.project_id,
  hypothesis->>'title',
  hypothesis->>'statement',
  COALESCE(hypothesis->>'status', 'active'),
  COALESCE((hypothesis->>'confidence')::numeric, 0.5),
  1,
  'seed',
  COALESCE(NULLIF(hypothesis->>'lastUpdated', '')::timestamptz, NOW()),
  COALESCE(NULLIF(hypothesis->>'lastUpdated', '')::timestamptz, NOW())
FROM research_workspaces workspace
CROSS JOIN LATERAL jsonb_array_elements(workspace.hypotheses) AS hypothesis
ON CONFLICT (id) DO NOTHING;

INSERT INTO hypothesis_versions (
  id, project_id, hypothesis_id, version, title, statement, status, confidence,
  change_reason, change_source, created_by, created_at
)
SELECT
  'HVR-' || hypothesis.id,
  hypothesis.project_id,
  hypothesis.id,
  1,
  hypothesis.title,
  hypothesis.statement,
  hypothesis.status,
  hypothesis.confidence,
  'Initial hypothesis migrated from the existing research workspace.',
  'migration',
  'seed',
  hypothesis.created_at
FROM hypotheses hypothesis
ON CONFLICT (hypothesis_id, version) DO NOTHING;

INSERT INTO hypothesis_evidence_links (
  id, project_id, hypothesis_id, evidence_id, relationship, rationale,
  created_by, created_at
)
SELECT
  'HLK-' || md5(hypothesis->>'id' || ':supporting:' || evidence_id),
  workspace.project_id,
  hypothesis->>'id',
  evidence_id,
  'supporting',
  'Migrated supporting-evidence relationship.',
  'seed',
  NOW()
FROM research_workspaces workspace
CROSS JOIN LATERAL jsonb_array_elements(workspace.hypotheses) AS hypothesis
CROSS JOIN LATERAL jsonb_array_elements_text(
  COALESCE(hypothesis->'supportingEvidence', '[]'::jsonb)
) AS linked(evidence_id)
JOIN evidence_records evidence
  ON evidence.project_id = workspace.project_id AND evidence.id = linked.evidence_id
ON CONFLICT (hypothesis_id, evidence_id) DO NOTHING;

INSERT INTO hypothesis_evidence_links (
  id, project_id, hypothesis_id, evidence_id, relationship, rationale,
  created_by, created_at
)
SELECT
  'HLK-' || md5(hypothesis->>'id' || ':opposing:' || evidence_id),
  workspace.project_id,
  hypothesis->>'id',
  evidence_id,
  'opposing',
  'Migrated opposing-evidence relationship.',
  'seed',
  NOW()
FROM research_workspaces workspace
CROSS JOIN LATERAL jsonb_array_elements(workspace.hypotheses) AS hypothesis
CROSS JOIN LATERAL jsonb_array_elements_text(
  COALESCE(hypothesis->'opposingEvidence', '[]'::jsonb)
) AS linked(evidence_id)
JOIN evidence_records evidence
  ON evidence.project_id = workspace.project_id AND evidence.id = linked.evidence_id
ON CONFLICT (hypothesis_id, evidence_id) DO NOTHING;

DROP TRIGGER IF EXISTS hypothesis_versions_are_append_only ON hypothesis_versions;
CREATE TRIGGER hypothesis_versions_are_append_only
  BEFORE UPDATE OR DELETE ON hypothesis_versions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

DROP TRIGGER IF EXISTS hypothesis_evidence_links_are_append_only ON hypothesis_evidence_links;
CREATE TRIGGER hypothesis_evidence_links_are_append_only
  BEFORE UPDATE OR DELETE ON hypothesis_evidence_links
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
