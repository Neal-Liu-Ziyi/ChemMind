ALTER TABLE agent_online_literature_searches
  DROP CONSTRAINT agent_online_literature_searches_max_results_check,
  ADD CONSTRAINT agent_online_literature_searches_max_results_check
    CHECK (max_results BETWEEN 1 AND 100);

ALTER TABLE agent_online_literature_candidates
  DROP CONSTRAINT agent_online_literature_candidates_rank_check,
  ADD CONSTRAINT agent_online_literature_candidates_rank_check
    CHECK (rank BETWEEN 1 AND 100),
  ADD COLUMN language TEXT CHECK (language IS NULL OR language = 'en');
