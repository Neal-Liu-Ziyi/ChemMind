CREATE TABLE research_briefs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL UNIQUE REFERENCES projects(id) ON DELETE CASCADE,
  current_version INTEGER NOT NULL DEFAULT 1 CHECK (current_version > 0),
  title TEXT NOT NULL,
  research_mode TEXT NOT NULL CHECK (research_mode IN (
    'reaction-optimization', 'reaction-discovery', 'mechanism'
  )),
  objective TEXT NOT NULL,
  scope JSONB NOT NULL CHECK (jsonb_typeof(scope) = 'array'),
  exclusions JSONB NOT NULL CHECK (jsonb_typeof(exclusions) = 'array'),
  success_criteria JSONB NOT NULL CHECK (jsonb_typeof(success_criteria) = 'array'),
  resource_limits JSONB NOT NULL CHECK (jsonb_typeof(resource_limits) = 'object'),
  budget_notes TEXT NOT NULL DEFAULT '',
  safety_boundaries JSONB NOT NULL CHECK (jsonb_typeof(safety_boundaries) = 'array'),
  approved_sources JSONB NOT NULL CHECK (jsonb_typeof(approved_sources) = 'array'),
  requested_outputs JSONB NOT NULL CHECK (jsonb_typeof(requested_outputs) = 'array'),
  information_cutoff TIMESTAMPTZ NOT NULL,
  approval_policy TEXT NOT NULL CHECK (approval_policy = 'researcher-gated'),
  status TEXT NOT NULL CHECK (status IN ('draft', 'ready-for-review', 'approved')),
  researcher_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT NOT NULL DEFAULT 'researcher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, id),
  CONSTRAINT approved_research_brief_requires_confirmation
    CHECK (status <> 'approved' OR researcher_confirmed)
);

CREATE TABLE research_brief_versions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  brief_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  title TEXT NOT NULL,
  research_mode TEXT NOT NULL CHECK (research_mode IN (
    'reaction-optimization', 'reaction-discovery', 'mechanism'
  )),
  objective TEXT NOT NULL,
  scope JSONB NOT NULL CHECK (jsonb_typeof(scope) = 'array'),
  exclusions JSONB NOT NULL CHECK (jsonb_typeof(exclusions) = 'array'),
  success_criteria JSONB NOT NULL CHECK (jsonb_typeof(success_criteria) = 'array'),
  resource_limits JSONB NOT NULL CHECK (jsonb_typeof(resource_limits) = 'object'),
  budget_notes TEXT NOT NULL DEFAULT '',
  safety_boundaries JSONB NOT NULL CHECK (jsonb_typeof(safety_boundaries) = 'array'),
  approved_sources JSONB NOT NULL CHECK (jsonb_typeof(approved_sources) = 'array'),
  requested_outputs JSONB NOT NULL CHECK (jsonb_typeof(requested_outputs) = 'array'),
  information_cutoff TIMESTAMPTZ NOT NULL,
  approval_policy TEXT NOT NULL CHECK (approval_policy = 'researcher-gated'),
  status TEXT NOT NULL CHECK (status IN ('draft', 'ready-for-review', 'approved')),
  change_reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT NOT NULL DEFAULT 'researcher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (brief_id, version),
  FOREIGN KEY (project_id, brief_id)
    REFERENCES research_briefs(project_id, id) ON DELETE CASCADE,
  CONSTRAINT approved_research_brief_version_requires_confirmation
    CHECK (status <> 'approved' OR researcher_confirmed)
);

CREATE TRIGGER research_brief_versions_are_append_only
  BEFORE UPDATE OR DELETE ON research_brief_versions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX research_briefs_project_status_idx
  ON research_briefs (project_id, status, updated_at DESC);

CREATE INDEX research_brief_versions_history_idx
  ON research_brief_versions (brief_id, version DESC);
