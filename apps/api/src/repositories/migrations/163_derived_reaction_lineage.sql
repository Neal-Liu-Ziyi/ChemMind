-- Upstream structure changes must refresh dependent target/plan bindings even
-- when no new hypothesis or Evidence row is written by a reaction revision.
CREATE TRIGGER progress_reaction_record_source AFTER INSERT ON reaction_records
FOR EACH ROW EXECUTE FUNCTION enqueue_research_progress_refresh();
CREATE TRIGGER progress_component_encoding_source AFTER INSERT ON component_structure_encodings
FOR EACH ROW EXECUTE FUNCTION enqueue_research_progress_refresh();

INSERT INTO research_progress_refresh_queue(project_id,reason)
SELECT DISTINCT e.project_id,'derived-reaction-lineage-enabled'
FROM evidence_records e JOIN projects p ON p.id=e.project_id
WHERE e.provenance->>'recordContract'='planned-reaction-v1'
AND p.status='active' AND p.mode<>'public-sandbox'
ON CONFLICT(project_id) DO UPDATE SET reason=EXCLUDED.reason,requested_at=NOW(),retry_at=NOW();
