ALTER TABLE experiment_result_records ALTER COLUMN reaction_id DROP NOT NULL;
ALTER TABLE experiment_result_records ALTER COLUMN evidence_confidence DROP NOT NULL;
CREATE TABLE experiment_raw_files (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 filename TEXT NOT NULL,
 media_type TEXT NOT NULL,
 byte_size BIGINT NOT NULL CHECK(byte_size>0),
 sha256 TEXT NOT NULL,
 storage_path TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(project_id,id),UNIQUE(project_id,sha256)
);
CREATE TABLE experiment_result_revisions (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 result_id TEXT NOT NULL,
 version INTEGER NOT NULL CHECK(version>0),
 input JSONB NOT NULL,
 input_hash TEXT NOT NULL,
 context_hash TEXT NOT NULL,
 analysis JSONB NOT NULL,
 evidence_id TEXT NOT NULL,
 reason TEXT NOT NULL,
 request_id TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(project_id,id),UNIQUE(result_id,version),UNIQUE(project_id,request_id),
 FOREIGN KEY(project_id,result_id) REFERENCES experiment_result_records(project_id,id) ON DELETE CASCADE,
 FOREIGN KEY(project_id,evidence_id) REFERENCES evidence_records(project_id,id)
);
CREATE TABLE experiment_result_file_links (
 project_id TEXT NOT NULL,
 revision_id TEXT NOT NULL,
 file_id TEXT NOT NULL,
 sha256 TEXT NOT NULL,
 PRIMARY KEY(revision_id,file_id),
 FOREIGN KEY(project_id,revision_id) REFERENCES experiment_result_revisions(project_id,id) ON DELETE CASCADE,
 FOREIGN KEY(project_id,file_id) REFERENCES experiment_raw_files(project_id,id)
);
CREATE TRIGGER raw_files_immutable BEFORE UPDATE OR DELETE ON experiment_raw_files FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER result_revisions_immutable BEFORE UPDATE OR DELETE ON experiment_result_revisions FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER result_files_immutable BEFORE UPDATE OR DELETE ON experiment_result_file_links FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
CREATE TRIGGER progress_measurement_revision AFTER INSERT ON experiment_result_revisions FOR EACH ROW EXECUTE FUNCTION enqueue_research_progress_refresh();

CREATE VIEW current_experiment_results AS
SELECT r.id,r.project_id,r.experiment_id,r.candidate_id,r.hypothesis_id,
 COALESCE(v.evidence_id,r.evidence_id) AS evidence_id,r.reaction_id,
 COALESCE(v.analysis->>'primaryOutcome',r.hypothesis_outcome) AS hypothesis_outcome,
 r.reaction_outcome,r.information_cutoff,r.modeling_dataset_snapshot_id,r.model_run_id,
 COALESCE((v.input->>'observedAt')::timestamptz,r.observed_at) AS observed_at,
 COALESCE(v.created_at,r.available_to_system_at) AS available_to_system_at,
 COALESCE(v.created_at,r.recorded_at) AS recorded_at,r.submission_key,
 COALESCE(v.input->>'summary',r.summary) AS summary,r.evidence_confidence,r.researcher_confirmed,
 r.provenance||CASE WHEN v.id IS NOT NULL THEN jsonb_build_object('revisionId',v.id,'version',v.version,'recordingMode',v.input->>'recordingMode','measurementInput',v.input,'measurementAnalysis',v.analysis) ELSE '{}'::jsonb END AS provenance,
 r.created_by,r.immutable,COALESCE(v.version,1) AS current_version
FROM experiment_result_records r
LEFT JOIN LATERAL (SELECT * FROM experiment_result_revisions WHERE result_id=r.id ORDER BY version DESC LIMIT 1) v ON TRUE;

CREATE VIEW superseded_measurement_evidence AS
SELECT old.evidence_id,latest.evidence_id AS superseded_by
FROM experiment_result_revisions old
JOIN LATERAL (SELECT evidence_id,version FROM experiment_result_revisions WHERE result_id=old.result_id ORDER BY version DESC LIMIT 1) latest ON latest.version>old.version;
CREATE VIEW current_hypothesis_evidence_links AS
SELECT l.* FROM hypothesis_evidence_links l WHERE NOT EXISTS(SELECT 1 FROM superseded_measurement_evidence s WHERE s.evidence_id=l.evidence_id);
