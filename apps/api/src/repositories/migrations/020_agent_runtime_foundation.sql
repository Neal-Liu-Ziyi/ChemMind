CREATE TABLE agent_role_definitions (
  role_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  status TEXT NOT NULL CHECK (status IN ('draft', 'active', 'deprecated')),
  display_name TEXT NOT NULL,
  prompt TEXT NOT NULL,
  definition JSONB NOT NULL CHECK (jsonb_typeof(definition) = 'object'),
  token_estimate INTEGER NOT NULL CHECK (token_estimate > 0),
  content_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (role_id, version)
);

CREATE TABLE workflow_protocols (
  protocol_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  name TEXT NOT NULL,
  research_mode TEXT NOT NULL CHECK (research_mode IN (
    'reaction-optimization', 'reaction-discovery', 'mechanism'
  )),
  status TEXT NOT NULL CHECK (status IN ('draft', 'active', 'deprecated')),
  initial_state TEXT NOT NULL,
  terminal_states JSONB NOT NULL CHECK (jsonb_typeof(terminal_states) = 'array'),
  transitions JSONB NOT NULL CHECK (jsonb_typeof(transitions) = 'object'),
  role_bindings JSONB NOT NULL CHECK (jsonb_typeof(role_bindings) = 'object'),
  required_tools_skills JSONB NOT NULL CHECK (jsonb_typeof(required_tools_skills) = 'array'),
  context_contracts JSONB NOT NULL CHECK (jsonb_typeof(context_contracts) = 'array'),
  verification_requirements JSONB NOT NULL CHECK (jsonb_typeof(verification_requirements) = 'array'),
  approval_points JSONB NOT NULL CHECK (jsonb_typeof(approval_points) = 'array'),
  retry_revision_budget JSONB NOT NULL CHECK (jsonb_typeof(retry_revision_budget) = 'object'),
  timeout_policy JSONB NOT NULL CHECK (jsonb_typeof(timeout_policy) = 'object'),
  evaluation_version TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (protocol_id, version)
);

CREATE TABLE agent_runs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  program_id TEXT NOT NULL REFERENCES research_programs(id),
  research_brief_id TEXT NOT NULL,
  research_brief_version INTEGER NOT NULL CHECK (research_brief_version > 0),
  workflow_protocol_id TEXT NOT NULL,
  workflow_protocol_version INTEGER NOT NULL CHECK (workflow_protocol_version > 0),
  run_instruction TEXT NOT NULL,
  information_cutoff TIMESTAMPTZ NOT NULL,
  approval_policy TEXT NOT NULL CHECK (approval_policy = 'researcher-gated'),
  status TEXT NOT NULL CHECK (status IN (
    'created', 'planned', 'queued', 'leased', 'running',
    'waiting-for-tool', 'waiting-for-worker', 'waiting-for-review',
    'waiting-for-researcher', 'verifying', 'retrying', 'recovering',
    'blocked', 'completed', 'failed', 'cancelled', 'unsafe-invalid'
  )),
  budget JSONB NOT NULL CHECK (jsonb_typeof(budget) = 'object'),
  model_provider_ref TEXT,
  model_ref TEXT,
  component_versions JSONB NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(component_versions) = 'object'),
  proposed_state JSONB NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(proposed_state) = 'object'),
  verified_state JSONB NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(verified_state) = 'object'),
  state_version INTEGER NOT NULL DEFAULT 1 CHECK (state_version > 0),
  idempotency_key TEXT NOT NULL,
  outcome TEXT CHECK (outcome IN (
    'autonomous_verified_success', 'assisted_verified_success',
    'unverified_success', 'failed', 'unsafe_invalid', 'cancelled'
  )),
  created_by TEXT NOT NULL DEFAULT 'researcher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  UNIQUE (project_id, idempotency_key),
  UNIQUE (project_id, id),
  FOREIGN KEY (research_brief_id, research_brief_version)
    REFERENCES research_brief_versions(brief_id, version),
  FOREIGN KEY (workflow_protocol_id, workflow_protocol_version)
    REFERENCES workflow_protocols(protocol_id, version)
);

CREATE TABLE agent_steps (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  parent_step_id TEXT REFERENCES agent_steps(id),
  worker_role TEXT NOT NULL,
  objective TEXT NOT NULL,
  input_refs JSONB NOT NULL CHECK (jsonb_typeof(input_refs) = 'array'),
  allowed_tools JSONB NOT NULL CHECK (jsonb_typeof(allowed_tools) = 'array'),
  allowed_sources JSONB NOT NULL CHECK (jsonb_typeof(allowed_sources) = 'array'),
  information_cutoff TIMESTAMPTZ NOT NULL,
  budget JSONB NOT NULL CHECK (jsonb_typeof(budget) = 'object'),
  output_schema TEXT NOT NULL,
  side_effect_level TEXT NOT NULL CHECK (side_effect_level IN (
    'read-only', 'draft-only', 'researcher-confirmed', 'high-risk'
  )),
  status TEXT NOT NULL CHECK (status IN (
    'created', 'queued', 'running', 'waiting-for-tool', 'waiting-for-worker',
    'waiting-for-review', 'waiting-for-researcher', 'verifying',
    'completed', 'failed', 'cancelled', 'unsafe-invalid'
  )),
  proposed_state JSONB NOT NULL DEFAULT '{}'::jsonb,
  verified_state JSONB NOT NULL DEFAULT '{}'::jsonb,
  error JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ
);

CREATE TABLE agent_requirements (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  requirement_type TEXT NOT NULL CHECK (requirement_type IN (
    'success-criterion', 'safety-boundary', 'requested-output', 'workflow'
  )),
  statement TEXT NOT NULL,
  verification_method TEXT NOT NULL,
  expected TEXT NOT NULL,
  evidence_artifact_ids JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(evidence_artifact_ids) = 'array'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'limited', 'failed')),
  verified_by TEXT,
  limitations JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(limitations) = 'array'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_artifacts (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT NOT NULL REFERENCES agent_steps(id) ON DELETE CASCADE,
  artifact_type TEXT NOT NULL CHECK (artifact_type IN (
    'task-plan', 'finding', 'structured-extraction', 'evidence-draft',
    'hypothesis-draft', 'experiment-proposal', 'result-analysis',
    'review', 'verification-report'
  )),
  current_version INTEGER NOT NULL DEFAULT 1 CHECK (current_version > 0),
  status TEXT NOT NULL CHECK (status IN (
    'draft', 'proposed', 'awaiting-verification', 'verified',
    'awaiting-review', 'approved', 'rejected'
  )),
  required_reviewer TEXT NOT NULL,
  risk_level TEXT NOT NULL,
  created_by_role TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (run_id, id)
);

CREATE TABLE agent_artifact_versions (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT NOT NULL REFERENCES agent_steps(id) ON DELETE CASCADE,
  artifact_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  content JSONB NOT NULL CHECK (jsonb_typeof(content) = 'object'),
  source_span_ids JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(source_span_ids) = 'array'),
  proposed_changes JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(proposed_changes) = 'array'),
  created_by_role TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (artifact_id, version),
  FOREIGN KEY (run_id, artifact_id)
    REFERENCES agent_artifacts(run_id, id) ON DELETE CASCADE
);

CREATE TABLE agent_approval_requests (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  artifact_id TEXT NOT NULL,
  approval_type TEXT NOT NULL CHECK (approval_type IN (
    'run-plan', 'scientific-record', 'experiment-proposal', 'high-risk-action'
  )),
  requested_action TEXT NOT NULL,
  rationale TEXT NOT NULL,
  risk_level TEXT NOT NULL,
  required_reviewer TEXT NOT NULL CHECK (required_reviewer = 'researcher'),
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  decision_reason TEXT,
  researcher_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  requested_by_role TEXT NOT NULL,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_by TEXT,
  decided_at TIMESTAMPTZ,
  FOREIGN KEY (run_id, artifact_id)
    REFERENCES agent_artifacts(run_id, id)
);

CREATE TABLE agent_session_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_id TEXT REFERENCES agent_steps(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN (
    'system', 'harness', 'agent', 'researcher', 'auditor'
  )),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(payload) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_workflow_transition_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  from_state TEXT,
  to_state TEXT NOT NULL,
  reason TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('harness', 'researcher')),
  policy_version TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_role_definitions_are_append_only
  BEFORE UPDATE OR DELETE ON agent_role_definitions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER workflow_protocols_are_append_only
  BEFORE UPDATE OR DELETE ON workflow_protocols
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER agent_artifact_versions_are_append_only
  BEFORE UPDATE OR DELETE ON agent_artifact_versions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER agent_session_events_are_append_only
  BEFORE UPDATE OR DELETE ON agent_session_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE TRIGGER agent_workflow_transitions_are_append_only
  BEFORE UPDATE OR DELETE ON agent_workflow_transition_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_runs_project_time_idx ON agent_runs (project_id, created_at DESC);
CREATE INDEX agent_runs_status_idx ON agent_runs (status, updated_at DESC);
CREATE INDEX agent_steps_run_time_idx ON agent_steps (run_id, created_at, id);
CREATE INDEX agent_requirements_run_idx ON agent_requirements (run_id, requirement_type, status);
CREATE INDEX agent_artifacts_run_idx ON agent_artifacts (run_id, status, created_at);
CREATE INDEX agent_approvals_run_idx ON agent_approval_requests (run_id, status, requested_at);
CREATE INDEX agent_session_events_run_sequence_idx ON agent_session_events (run_id, sequence);
CREATE INDEX agent_transition_events_run_sequence_idx ON agent_workflow_transition_events (run_id, sequence);
