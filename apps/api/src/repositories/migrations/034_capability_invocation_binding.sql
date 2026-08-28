ALTER TABLE agent_capability_requests
  ADD COLUMN request_fingerprint TEXT,
  ADD COLUMN discovery_round INTEGER;

UPDATE agent_capability_requests
SET request_fingerprint = request_hash,
    discovery_round = 1
WHERE request_fingerprint IS NULL OR discovery_round IS NULL;

ALTER TABLE agent_capability_requests
  ALTER COLUMN request_fingerprint SET NOT NULL,
  ALTER COLUMN discovery_round SET NOT NULL,
  ADD CONSTRAINT agent_capability_requests_discovery_round_check
    CHECK (discovery_round > 0 AND discovery_round <= 3);

ALTER TABLE agent_tool_invocations
  ADD COLUMN capability_request_id TEXT REFERENCES agent_capability_requests(id),
  ADD COLUMN capability_authorization_id TEXT REFERENCES agent_capability_authorizations(id),
  ADD COLUMN capability_load_id TEXT REFERENCES agent_capability_schema_loads(id);

ALTER TABLE agent_tool_invocations
  ADD CONSTRAINT agent_tool_invocation_binding_all_or_none
  CHECK (
    (capability_request_id IS NULL AND capability_authorization_id IS NULL AND capability_load_id IS NULL)
    OR (capability_request_id IS NOT NULL AND capability_authorization_id IS NOT NULL AND capability_load_id IS NOT NULL)
  );

CREATE INDEX agent_capability_requests_fingerprint_idx
  ON agent_capability_requests (run_id, step_id, request_fingerprint, discovery_round);

CREATE INDEX agent_tool_invocations_capability_binding_idx
  ON agent_tool_invocations (capability_request_id, capability_authorization_id, capability_load_id);
