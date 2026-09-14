CREATE TABLE measurement_batch_receipts (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 request_id TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 records JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(project_id,request_id)
);
CREATE TRIGGER measurement_batches_immutable BEFORE UPDATE OR DELETE ON measurement_batch_receipts
 FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
