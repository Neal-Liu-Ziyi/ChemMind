ALTER TABLE literature_knowledge_cards ADD COLUMN updated_at TIMESTAMPTZ;
-- Historical card update times are unknown; do not backdate them from creation.
CREATE FUNCTION timestamp_literature_card_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' OR OLD.card IS DISTINCT FROM NEW.card OR OLD.version IS DISTINCT FROM NEW.version THEN
  NEW.updated_at=clock_timestamp();
 ELSE
  NEW.updated_at=OLD.updated_at;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER literature_card_update_time BEFORE INSERT OR UPDATE ON literature_knowledge_cards FOR EACH ROW EXECUTE FUNCTION timestamp_literature_card_update();
