ALTER TABLE research_chat_jobs DROP CONSTRAINT research_chat_jobs_state_check;
ALTER TABLE research_chat_jobs ADD CONSTRAINT research_chat_jobs_state_check
  CHECK (state IN ('queued','running','completed','failed','cancelled','awaiting-budget'));
ALTER TABLE research_chat_jobs
  ADD COLUMN budget JSONB NOT NULL DEFAULT '{"perCallTokens":48000,"totalTokens":85000,"modelCalls":8}',
  ADD COLUMN budget_request JSONB,
  ADD COLUMN resume_state JSONB;
