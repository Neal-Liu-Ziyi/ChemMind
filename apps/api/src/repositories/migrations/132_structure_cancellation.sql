ALTER TABLE literature_extractions DROP CONSTRAINT literature_extractions_state_check;
ALTER TABLE literature_extractions ADD CONSTRAINT literature_extractions_state_check CHECK(state IN ('queued','running','completed','failed','cancelled'));
ALTER TABLE literature_extractions ADD COLUMN started_at TIMESTAMPTZ, ADD COLUMN failure_code TEXT;
