ALTER TABLE agent_approval_requests
  DROP CONSTRAINT agent_approval_requests_approval_type_check,
  ADD CONSTRAINT agent_approval_requests_approval_type_check
    CHECK (approval_type IN (
      'run-plan', 'scientific-record', 'experiment-proposal',
      'high-risk-action', 'worker-audit'
    ));
