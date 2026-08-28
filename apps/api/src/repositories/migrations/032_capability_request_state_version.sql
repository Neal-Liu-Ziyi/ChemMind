ALTER TABLE agent_capability_requests
  DISABLE TRIGGER agent_capability_requests_are_append_only;

ALTER TABLE agent_capability_requests
  ADD COLUMN run_state_version INTEGER;

UPDATE agent_capability_requests request
SET run_state_version = run.state_version
FROM agent_runs run
WHERE run.id = request.run_id;

ALTER TABLE agent_capability_requests
  ALTER COLUMN run_state_version SET NOT NULL,
  ADD CONSTRAINT agent_capability_requests_run_state_version_check
    CHECK (run_state_version > 0);

ALTER TABLE agent_capability_requests
  ENABLE TRIGGER agent_capability_requests_are_append_only;
