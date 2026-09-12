CREATE TABLE literature_molecular_candidate_reviews (
 id BIGSERIAL PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 image_task_id TEXT NOT NULL REFERENCES literature_molecular_images(id) ON DELETE CASCADE,
 candidate_index INTEGER NOT NULL CHECK(candidate_index BETWEEN 0 AND 15),
 version INTEGER NOT NULL CHECK(version>0),
 source_hash TEXT NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('correct','exclude','restore')),
 payload JSONB NOT NULL,
 reason TEXT NOT NULL,
 request_id TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(image_task_id,candidate_index,version),
 UNIQUE(project_id,request_id)
);
CREATE TRIGGER molecular_candidate_reviews_immutable BEFORE UPDATE ON literature_molecular_candidate_reviews FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
