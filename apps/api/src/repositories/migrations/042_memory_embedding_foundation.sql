CREATE TABLE agent_embedding_profiles (
  id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  status TEXT NOT NULL CHECK (status IN ('evaluation', 'approved', 'disabled')),
  provider_type TEXT NOT NULL CHECK (provider_type IN ('openai-compatible', 'local', 'test')),
  model_ref TEXT NOT NULL,
  dimensions INTEGER NOT NULL CHECK (dimensions BETWEEN 2 AND 4096),
  distance_metric TEXT NOT NULL CHECK (distance_metric = 'cosine'),
  normalization TEXT NOT NULL CHECK (normalization = 'l2'),
  input_schema_version TEXT NOT NULL,
  max_input_characters INTEGER NOT NULL CHECK (max_input_characters BETWEEN 128 AND 100000),
  configuration JSONB NOT NULL CHECK (jsonb_typeof(configuration) = 'object'),
  content_hash TEXT NOT NULL,
  created_by TEXT NOT NULL,
  researcher_confirmed BOOLEAN NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (id, version),
  CHECK (status <> 'approved' OR researcher_confirmed = TRUE)
);

CREATE TABLE agent_memory_embeddings (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  memory_id TEXT NOT NULL REFERENCES agent_memory_items(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  record_status TEXT NOT NULL CHECK (record_status IN ('evaluation', 'active')),
  memory_input_hash TEXT NOT NULL,
  source_refs_hash TEXT NOT NULL,
  information_cutoff TIMESTAMPTZ,
  dimensions INTEGER NOT NULL CHECK (dimensions BETWEEN 2 AND 4096),
  embedding DOUBLE PRECISION[] NOT NULL,
  vector_norm DOUBLE PRECISION NOT NULL CHECK (vector_norm > 0),
  vector_hash TEXT NOT NULL,
  created_in_run_id TEXT REFERENCES agent_runs(id) ON DELETE SET NULL,
  created_by TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, profile_version)
    REFERENCES agent_embedding_profiles(id, version),
  CHECK (cardinality(embedding) = dimensions),
  UNIQUE (memory_id, profile_id, profile_version, memory_input_hash)
);

CREATE TABLE agent_memory_embedding_events (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  embedding_id TEXT NOT NULL REFERENCES agent_memory_embeddings(id) ON DELETE CASCADE,
  memory_id TEXT NOT NULL REFERENCES agent_memory_items(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('created', 'invalidated')),
  reason_code TEXT NOT NULL,
  source_memory_event_id TEXT REFERENCES agent_memory_events(id) ON DELETE SET NULL,
  payload JSONB NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agent_embedding_profile_evaluations (
  sequence BIGSERIAL UNIQUE,
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  evaluator_version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('passed', 'limited', 'failed')),
  case_definitions JSONB NOT NULL CHECK (jsonb_typeof(case_definitions) = 'array'),
  metrics JSONB NOT NULL CHECK (jsonb_typeof(metrics) = 'object'),
  gates JSONB NOT NULL CHECK (jsonb_typeof(gates) = 'object'),
  case_results JSONB NOT NULL CHECK (jsonb_typeof(case_results) = 'array'),
  evaluation_hash TEXT NOT NULL,
  created_by TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (profile_id, profile_version)
    REFERENCES agent_embedding_profiles(id, version)
);

CREATE FUNCTION invalidate_memory_embeddings_from_terminal_event()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.event_type IN ('rejected', 'superseded', 'expired', 'archived', 'revoked') THEN
    INSERT INTO agent_memory_embedding_events (
      id, embedding_id, memory_id, event_type, reason_code,
      source_memory_event_id, payload, idempotency_key
    )
    SELECT
      'EMBE-' || NEW.id || '-' || embedding.id,
      embedding.id,
      embedding.memory_id,
      'invalidated',
      'MEMORY_' || upper(NEW.event_type),
      NEW.id,
      jsonb_build_object('memoryEventType', NEW.event_type, 'automatic', TRUE),
      'memory-terminal:' || NEW.id || ':' || embedding.id
    FROM agent_memory_embeddings embedding
    WHERE embedding.memory_id = NEW.memory_id
      AND NOT EXISTS (
        SELECT 1 FROM agent_memory_embedding_events existing
        WHERE existing.embedding_id = embedding.id AND existing.event_type = 'invalidated'
      );
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER terminal_memory_events_invalidate_embeddings
  AFTER INSERT ON agent_memory_events
  FOR EACH ROW EXECUTE FUNCTION invalidate_memory_embeddings_from_terminal_event();

CREATE TRIGGER agent_embedding_profiles_are_append_only
  BEFORE UPDATE OR DELETE ON agent_embedding_profiles
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_memory_embeddings_are_append_only
  BEFORE UPDATE OR DELETE ON agent_memory_embeddings
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_memory_embedding_events_are_append_only
  BEFORE UPDATE OR DELETE ON agent_memory_embedding_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER agent_embedding_profile_evaluations_are_append_only
  BEFORE UPDATE OR DELETE ON agent_embedding_profile_evaluations
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

CREATE INDEX agent_memory_embeddings_memory_profile_idx
  ON agent_memory_embeddings (memory_id, profile_id, profile_version, sequence);
CREATE INDEX agent_memory_embedding_events_embedding_sequence_idx
  ON agent_memory_embedding_events (embedding_id, sequence);
CREATE INDEX agent_embedding_profile_evaluations_profile_idx
  ON agent_embedding_profile_evaluations (profile_id, profile_version, sequence DESC);
