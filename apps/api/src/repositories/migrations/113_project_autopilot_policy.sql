CREATE TABLE agent_project_autopilot_policies (
  sequence BIGSERIAL UNIQUE,
  id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
  program_id TEXT NOT NULL REFERENCES research_programs(id) ON DELETE RESTRICT,
  research_brief_id TEXT NOT NULL REFERENCES research_briefs(id) ON DELETE RESTRICT,
  research_brief_version INTEGER NOT NULL CHECK (research_brief_version > 0),
  policy_version TEXT NOT NULL,
  policy JSONB NOT NULL CHECK (jsonb_typeof(policy) = 'object'),
  policy_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status = 'active'),
  reason TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher' CHECK (created_by = 'researcher'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (id, version)
);

CREATE TABLE agent_autopilot_decisions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  policy_id TEXT NOT NULL,
  policy_version INTEGER NOT NULL,
  policy_hash TEXT NOT NULL,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE RESTRICT,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
  research_brief_id TEXT NOT NULL REFERENCES research_briefs(id) ON DELETE RESTRICT,
  research_brief_version INTEGER NOT NULL CHECK (research_brief_version > 0),
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  risk_class TEXT NOT NULL CHECK (risk_class IN ('low-risk-automatic', 'researcher-required', 'denied')),
  decision TEXT NOT NULL CHECK (decision IN ('auto-execute', 'await-researcher', 'deny')),
  side_effect_level TEXT NOT NULL CHECK (side_effect_level IN ('read-only', 'draft-only', 'formal-write', 'external-action', 'laboratory-action')),
  reason_codes JSONB NOT NULL CHECK (jsonb_typeof(reason_codes) = 'array'),
  context_hash TEXT NOT NULL,
  decision_hash TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL DEFAULT 'harness-autopilot' CHECK (created_by = 'harness-autopilot'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (policy_id, policy_version) REFERENCES agent_project_autopilot_policies(id, version) ON DELETE RESTRICT
);

ALTER TABLE agent_approval_requests ADD COLUMN autopilot_decision_id TEXT REFERENCES agent_autopilot_decisions(id) ON DELETE RESTRICT;
ALTER TABLE agent_online_literature_candidate_decisions ADD COLUMN autopilot_decision_id TEXT REFERENCES agent_autopilot_decisions(id) ON DELETE RESTRICT;
ALTER TABLE agent_online_literature_acquisitions ADD COLUMN autopilot_decision_id TEXT REFERENCES agent_autopilot_decisions(id) ON DELETE RESTRICT;

ALTER TABLE agent_online_literature_candidate_decisions DROP CONSTRAINT IF EXISTS agent_online_literature_candidate_decisions_created_by_check;
ALTER TABLE agent_online_literature_candidate_decisions ADD CONSTRAINT agent_online_literature_candidate_decisions_created_by_check CHECK (created_by IN ('researcher', 'harness-autopilot'));
ALTER TABLE agent_online_literature_acquisitions DROP CONSTRAINT IF EXISTS agent_online_literature_acquisitions_created_by_check;
ALTER TABLE agent_online_literature_acquisitions ADD CONSTRAINT agent_online_literature_acquisitions_created_by_check CHECK (created_by IN ('researcher', 'harness-autopilot'));

CREATE INDEX agent_project_autopilot_policies_project_idx ON agent_project_autopilot_policies(project_id, sequence DESC);
CREATE INDEX agent_autopilot_decisions_run_idx ON agent_autopilot_decisions(run_id, sequence);

CREATE TRIGGER agent_project_autopilot_policies_are_append_only BEFORE UPDATE OR DELETE ON agent_project_autopilot_policies FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_autopilot_decisions_are_append_only BEFORE UPDATE OR DELETE ON agent_autopilot_decisions FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

ALTER TABLE agent_research_intake_events DROP CONSTRAINT IF EXISTS agent_research_intake_events_event_type_check;
ALTER TABLE agent_research_intake_events ADD CONSTRAINT agent_research_intake_events_event_type_check CHECK (event_type IN (
  'request-created','brief-approved','autopilot-policy-confirmed','run-created','plan-created',
  'plan-approved','plan-rejected','discovery-started','discovery-completed','discovery-blocked',
  'local-retrieval-started','local-retrieval-completed','local-retrieval-blocked','workflow-advanced'
));
