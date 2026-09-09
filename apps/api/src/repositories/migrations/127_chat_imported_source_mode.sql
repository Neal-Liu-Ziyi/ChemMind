ALTER TABLE research_chat_jobs ADD COLUMN source_mode TEXT CHECK (source_mode IN ('imported'));
