CREATE TABLE literature_extraction_progress (
 extraction_id TEXT PRIMARY KEY REFERENCES literature_extractions(id) ON DELETE CASCADE,
 phase TEXT NOT NULL,
 completed_pages INTEGER,
 total_pages INTEGER,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
