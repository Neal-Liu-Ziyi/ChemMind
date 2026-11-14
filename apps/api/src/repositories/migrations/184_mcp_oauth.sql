ALTER TABLE mcp_connections ADD COLUMN auth_mode TEXT NOT NULL DEFAULT 'bearer' CHECK(auth_mode IN ('bearer','oauth'));
ALTER TABLE mcp_connections ADD COLUMN oauth_state JSONB;
