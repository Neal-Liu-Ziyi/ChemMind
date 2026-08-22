CREATE OR REPLACE FUNCTION prevent_ledger_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('auto_r.allow_ledger_reset', TRUE) = 'on' THEN
    RETURN OLD;
  END IF;

  IF TG_OP = 'DELETE'
     AND current_setting('auto_r.allow_unreferenced_evidence_delete', TRUE) = 'on'
     AND TG_TABLE_NAME IN ('evidence_records', 'literature_evidence_spans') THEN
    RETURN OLD;
  END IF;

  RAISE EXCEPTION '% records are append-only', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;
