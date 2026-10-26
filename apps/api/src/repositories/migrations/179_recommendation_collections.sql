ALTER TABLE recommendation_runs DROP CONSTRAINT recommendation_runs_origin_kind_check;
ALTER TABLE recommendation_runs ADD CONSTRAINT recommendation_runs_origin_kind_check CHECK(origin_kind IN ('exploration','scheme','conversation'));
