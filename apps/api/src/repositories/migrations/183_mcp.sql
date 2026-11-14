CREATE TABLE mcp_connections (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, transport TEXT NOT NULL CHECK(transport IN ('http','stdio')),
 endpoint TEXT NOT NULL, project_ids TEXT[] NOT NULL, enabled BOOLEAN NOT NULL DEFAULT TRUE,
 secret TEXT, tools JSONB NOT NULL DEFAULT '[]', approvals JSONB NOT NULL DEFAULT '{}',
 status TEXT NOT NULL DEFAULT 'untested', error TEXT, revision INTEGER NOT NULL DEFAULT 1,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE mcp_tokens (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
 project_ids TEXT[] NOT NULL, scopes TEXT[] NOT NULL, expires_at TIMESTAMPTZ NOT NULL,
 revoked BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE mcp_datasets (
 id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), name TEXT NOT NULL,
 data JSONB NOT NULL, sha256 TEXT NOT NULL, provenance JSONB NOT NULL DEFAULT '{}',
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE mcp_tasks (
 id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), principal TEXT NOT NULL,
 request_key TEXT NOT NULL, input_hash TEXT NOT NULL, input JSONB NOT NULL,
 status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','waiting','cancelling','cancelled','failed','completed','unknown')),
 stage TEXT NOT NULL DEFAULT 'queued', result JSONB, error TEXT, remote_task_id TEXT,
 lease_token TEXT, lease_until TIMESTAMPTZ, cancel_requested BOOLEAN NOT NULL DEFAULT FALSE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(principal,project_id,request_key)
);
CREATE INDEX mcp_task_queue ON mcp_tasks(status,created_at);
CREATE TABLE mcp_artifacts (
 id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), task_id TEXT NOT NULL REFERENCES mcp_tasks(id),
 name TEXT NOT NULL, media_type TEXT NOT NULL, contents BYTEA NOT NULL, sha256 TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE mcp_audit (
 id BIGSERIAL PRIMARY KEY, principal TEXT NOT NULL, project_id TEXT, action TEXT NOT NULL,
 detail JSONB NOT NULL DEFAULT '{}', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
