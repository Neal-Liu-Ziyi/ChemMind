ALTER TABLE agent_conversation_supervisor_cases
  DROP CONSTRAINT IF EXISTS agent_conversation_supervisor_cases_case_key_check;
ALTER TABLE agent_conversation_supervisor_cases
  ADD CONSTRAINT agent_conversation_supervisor_cases_case_key_check CHECK (case_key IN (
    'greeting', 'insufficient', 'out-of-scope', 'optimization',
    'discovery', 'mechanism', 'active-greeting', 'workflow-follow-up'
  ));
