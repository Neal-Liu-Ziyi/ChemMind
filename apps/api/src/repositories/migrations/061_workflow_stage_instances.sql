CREATE TABLE agent_workflow_stage_instances (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  protocol_id TEXT NOT NULL,
  protocol_version INTEGER NOT NULL,
  stage_index INTEGER NOT NULL CHECK (stage_index >= 0),
  stage_id TEXT NOT NULL,
  primary_role TEXT NOT NULL,
  output_artifact_type TEXT NOT NULL,
  verification_gate TEXT NOT NULL,
  researcher_approval_required BOOLEAN NOT NULL,
  status TEXT NOT NULL CHECK (status IN (
    'pending', 'ready', 'in-progress', 'waiting-verification',
    'waiting-approval', 'completed', 'blocked', 'cancelled'
  )),
  artifact_ids JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(artifact_ids) = 'array'),
  verification_ids JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(verification_ids) = 'array'),
  approval_ids JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(approval_ids) = 'array'),
  state_version INTEGER NOT NULL DEFAULT 1 CHECK (state_version > 0),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (run_id, stage_index),
  UNIQUE (run_id, stage_id),
  FOREIGN KEY (protocol_id, protocol_version)
    REFERENCES workflow_protocols(protocol_id, version)
);

CREATE TABLE agent_workflow_stage_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  stage_instance_id TEXT NOT NULL REFERENCES agent_workflow_stage_instances(id) ON DELETE CASCADE,
  stage_index INTEGER NOT NULL,
  from_status TEXT,
  to_status TEXT NOT NULL,
  reason TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('harness', 'researcher')),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER agent_workflow_stage_events_are_append_only
  BEFORE UPDATE OR DELETE ON agent_workflow_stage_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_workflow_stage_instances_run_idx
  ON agent_workflow_stage_instances (run_id, stage_index);

CREATE INDEX agent_workflow_stage_events_run_idx
  ON agent_workflow_stage_events (run_id, sequence);
