CREATE TABLE IF NOT EXISTS research_programs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  domain TEXT NOT NULL DEFAULT 'chemistry'
    CHECK (domain = 'chemistry'),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO research_programs (id, name, description, domain)
VALUES (
  'PRG-CHEMISTRY-001',
  'Chemistry Research',
  'Chemistry-first research program for literature-grounded reaction discovery and experimental learning.',
  'chemistry'
)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS program_id TEXT;

UPDATE projects
SET program_id = 'PRG-CHEMISTRY-001'
WHERE program_id IS NULL;

ALTER TABLE projects
  ALTER COLUMN program_id SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'projects_program_id_fkey' AND conrelid = 'projects'::regclass
  ) THEN
    ALTER TABLE projects
      ADD CONSTRAINT projects_program_id_fkey
      FOREIGN KEY (program_id) REFERENCES research_programs(id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS projects_program_idx
  ON projects (program_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS research_program_events (
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES research_programs(id) ON DELETE CASCADE,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  actor_type TEXT NOT NULL DEFAULT 'researcher',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS research_program_events_time_idx
  ON research_program_events (program_id, occurred_at DESC);
