ALTER TABLE research_chat_jobs
  ADD COLUMN activity_attempt INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN execution_started_at TIMESTAMPTZ,
  ADD COLUMN execution_ended_at TIMESTAMPTZ;
CREATE TABLE research_chat_activity_events (
  sequence BIGSERIAL PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES research_chat_jobs(id) ON DELETE CASCADE,
  attempt INTEGER NOT NULL,
  event_type TEXT NOT NULL CHECK(event_type IN ('queued','started','phase','model-started','model-completed','model-failed','checkpoint','stop-requested','completed','failed','cancelled','requeued')),
  phase TEXT,
  details JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX research_chat_activity_job_idx ON research_chat_activity_events(job_id,sequence);
