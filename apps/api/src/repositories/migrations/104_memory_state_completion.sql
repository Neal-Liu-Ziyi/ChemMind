ALTER TABLE agent_memory_items
  ADD COLUMN created_in_step_id TEXT REFERENCES agent_steps(id) ON DELETE SET NULL;

ALTER TABLE agent_context_manifests
  ADD COLUMN system_procedural_memory_ids JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(system_procedural_memory_ids) = 'array');

CREATE TABLE agent_memory_verifications (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  memory_id TEXT NOT NULL REFERENCES agent_memory_items(id) ON DELETE CASCADE,
  run_id TEXT REFERENCES agent_runs(id) ON DELETE SET NULL,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  program_id TEXT,
  verifier_role TEXT NOT NULL CHECK (verifier_role = 'verifier-auditor'),
  verifier_version TEXT NOT NULL,
  classification TEXT NOT NULL CHECK (classification IN ('verified', 'rejected')),
  findings JSONB NOT NULL CHECK (jsonb_typeof(findings) = 'array'),
  candidate_hash TEXT NOT NULL,
  source_refs_hash TEXT NOT NULL,
  authority_preserved BOOLEAN NOT NULL,
  permission_expansion BOOLEAN NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
  verification_hash TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  created_by TEXT NOT NULL DEFAULT 'verifier-auditor' CHECK (created_by = 'verifier-auditor'),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (char_length(idempotency_key) BETWEEN 1 AND 240),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (memory_id, candidate_hash)
);

CREATE TABLE agent_memory_promotion_decisions (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  candidate_memory_id TEXT NOT NULL UNIQUE REFERENCES agent_memory_items(id) ON DELETE RESTRICT,
  promoted_memory_id TEXT NOT NULL UNIQUE REFERENCES agent_memory_items(id) ON DELETE RESTRICT,
  verification_id TEXT NOT NULL REFERENCES agent_memory_verifications(id) ON DELETE RESTRICT,
  candidate_hash TEXT NOT NULL,
  expected_verification_hash TEXT NOT NULL,
  target_scope_type TEXT NOT NULL CHECK (target_scope_type IN ('project', 'program')),
  target_scope_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher' CHECK (created_by = 'researcher'),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (char_length(idempotency_key) BETWEEN 1 AND 240),
  decision_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_user_preference_commands (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  user_scope_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('remember', 'revise', 'forget')),
  preference_key TEXT NOT NULL,
  previous_memory_id TEXT REFERENCES agent_memory_items(id) ON DELETE RESTRICT,
  resulting_memory_id TEXT REFERENCES agent_memory_items(id) ON DELETE RESTRICT,
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  researcher_confirmed BOOLEAN NOT NULL CHECK (researcher_confirmed),
  created_by TEXT NOT NULL DEFAULT 'researcher' CHECK (created_by = 'researcher'),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (char_length(idempotency_key) BETWEEN 1 AND 240),
  command_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((action = 'remember' AND previous_memory_id IS NULL AND resulting_memory_id IS NOT NULL)
    OR (action = 'revise' AND previous_memory_id IS NOT NULL AND resulting_memory_id IS NOT NULL)
    OR (action = 'forget' AND previous_memory_id IS NOT NULL AND resulting_memory_id IS NULL))
);

CREATE TRIGGER agent_memory_verifications_are_append_only
  BEFORE UPDATE OR DELETE ON agent_memory_verifications
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_memory_promotion_decisions_are_append_only
  BEFORE UPDATE OR DELETE ON agent_memory_promotion_decisions
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_user_preference_commands_are_append_only
  BEFORE UPDATE OR DELETE ON agent_user_preference_commands
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_memory_verifications_run_idx
  ON agent_memory_verifications (run_id, sequence);
CREATE INDEX agent_memory_promotion_decisions_scope_idx
  ON agent_memory_promotion_decisions (target_scope_type, target_scope_id, sequence);
CREATE INDEX agent_memory_items_step_idx
  ON agent_memory_items (created_in_step_id, sequence);

CREATE UNIQUE INDEX agent_memory_items_one_harness_run_shared_working_idx
  ON agent_memory_items (created_in_run_id)
  WHERE scope_type = 'run-shared'
    AND memory_type = 'working'
    AND content->>'memoryKind' = 'harness-run-shared-working';

CREATE UNIQUE INDEX agent_memory_items_one_harness_private_working_idx
  ON agent_memory_items (created_in_run_id, created_in_step_id, owner_agent_id)
  WHERE scope_type = 'agent-private'
    AND memory_type = 'working'
    AND content->>'memoryKind' = 'harness-agent-private-working';

CREATE FUNCTION settle_private_memory_after_step()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status IN ('completed', 'failed', 'cancelled', 'unsafe-invalid')
     AND OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO agent_memory_events (
      id, memory_id, run_id, agent_id, role_id, event_type, payload, idempotency_key
    )
    SELECT
      'MEME-STEP-SETTLE-' || NEW.id || '-' || memory.id,
      memory.id,
      NEW.run_id,
      'harness',
      NEW.worker_role,
      'expired',
      jsonb_build_object('reason', 'Agent-private working Memory settled with terminal Step', 'stepId', NEW.id, 'stepStatus', NEW.status, 'automatic', TRUE),
      'step-settle:' || NEW.id || ':' || memory.id
    FROM agent_memory_items memory
    WHERE memory.created_in_step_id = NEW.id
      AND memory.scope_type = 'agent-private'
      AND memory.memory_type = 'working'
      AND NOT EXISTS (
        SELECT 1 FROM agent_memory_events event
        WHERE event.memory_id = memory.id
          AND event.event_type IN ('rejected', 'superseded', 'expired', 'archived', 'revoked')
      )
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER terminal_step_settles_agent_private_memory
  AFTER UPDATE OF status ON agent_steps
  FOR EACH ROW EXECUTE FUNCTION settle_private_memory_after_step();

CREATE FUNCTION settle_memory_after_run()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status IN ('completed', 'failed', 'cancelled', 'unsafe-invalid')
     AND OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO agent_memory_events (
      id, memory_id, run_id, agent_id, role_id, event_type, payload, idempotency_key
    )
    SELECT
      'MEME-RUN-PRIVATE-' || NEW.id || '-' || memory.id,
      memory.id,
      NEW.id,
      'harness',
      NULL,
      'expired',
      jsonb_build_object('reason', 'Agent-private Memory settled with terminal Run', 'runStatus', NEW.status, 'automatic', TRUE),
      'run-private-settle:' || NEW.id || ':' || memory.id
    FROM agent_memory_items memory
    WHERE memory.created_in_run_id = NEW.id
      AND memory.scope_type = 'agent-private'
      AND NOT EXISTS (
        SELECT 1 FROM agent_memory_events event
        WHERE event.memory_id = memory.id
          AND event.event_type IN ('rejected', 'superseded', 'expired', 'archived', 'revoked')
      )
    ON CONFLICT DO NOTHING;

    INSERT INTO agent_memory_events (
      id, memory_id, run_id, agent_id, role_id, event_type, payload, idempotency_key
    )
    SELECT
      'MEME-RUN-SHARED-' || NEW.id || '-' || memory.id,
      memory.id,
      NEW.id,
      'harness',
      NULL,
      'archived',
      jsonb_build_object('reason', 'Run-shared Memory archived with terminal Run', 'runStatus', NEW.status, 'automatic', TRUE),
      'run-shared-settle:' || NEW.id || ':' || memory.id
    FROM agent_memory_items memory
    WHERE memory.created_in_run_id = NEW.id
      AND memory.scope_type = 'run-shared'
      AND NOT EXISTS (
        SELECT 1 FROM agent_memory_events event
        WHERE event.memory_id = memory.id
          AND event.event_type IN ('rejected', 'superseded', 'expired', 'archived', 'revoked')
      )
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER terminal_run_settles_scoped_memory
  AFTER UPDATE OF status ON agent_runs
  FOR EACH ROW EXECUTE FUNCTION settle_memory_after_run();
