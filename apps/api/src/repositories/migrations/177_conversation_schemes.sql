-- Plans can start from a conversation without fabricating an exploration run.
ALTER TABLE research_schemes ALTER COLUMN exploration_id DROP NOT NULL;
ALTER TABLE research_schemes ADD COLUMN conversation_input JSONB;
ALTER TABLE research_schemes ADD CONSTRAINT research_scheme_input_required
 CHECK (exploration_id IS NOT NULL OR conversation_input IS NOT NULL);
