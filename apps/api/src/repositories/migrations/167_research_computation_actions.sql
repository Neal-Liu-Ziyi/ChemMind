ALTER TABLE research_action_runs DROP CONSTRAINT research_action_runs_kind_check;
ALTER TABLE research_action_runs ADD CONSTRAINT research_action_runs_kind_check
 CHECK(kind IN ('measurement-check','analyze-data','read-source','compute'));
