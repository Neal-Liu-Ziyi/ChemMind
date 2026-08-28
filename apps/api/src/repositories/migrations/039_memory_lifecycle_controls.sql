ALTER TABLE agent_memory_events
  ADD COLUMN idempotency_key TEXT;

CREATE UNIQUE INDEX agent_memory_events_idempotency_idx
  ON agent_memory_events (memory_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX agent_memory_events_lifecycle_idx
  ON agent_memory_events (memory_id, sequence DESC)
  WHERE event_type IN ('rejected', 'superseded', 'expired', 'archived', 'revoked');

CREATE UNIQUE INDEX agent_memory_supersedes_once_idx
  ON agent_memory_items (supersedes_memory_id)
  WHERE supersedes_memory_id IS NOT NULL;
