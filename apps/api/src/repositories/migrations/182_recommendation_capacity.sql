-- Upgrade only the bundled two-request policy; custom capacity policies remain authoritative.
INSERT INTO provider_circuit_policies(policy_id,version,status,policy)
SELECT policy_id,2,'active',jsonb_set(policy,'{maxConcurrentRequests}','4'::jsonb)
FROM provider_circuit_policies
WHERE policy_id='model-provider-circuit-v1' AND version=1 AND status='active'
  AND policy->>'maxConcurrentRequests'='2'
  AND NOT EXISTS (SELECT 1 FROM provider_circuit_policies WHERE version>1)
ON CONFLICT DO NOTHING;
