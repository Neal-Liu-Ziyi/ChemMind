ALTER TABLE agent_conversation_supervisor_cases
  DROP CONSTRAINT IF EXISTS agent_conversation_supervisor_cases_case_key_key;
ALTER TABLE agent_conversation_supervisor_cases
  ADD COLUMN case_version INTEGER NOT NULL DEFAULT 1 CHECK (case_version > 0);
ALTER TABLE agent_conversation_supervisor_cases
  ADD CONSTRAINT agent_conversation_supervisor_cases_key_version_unique UNIQUE (case_key, case_version);
