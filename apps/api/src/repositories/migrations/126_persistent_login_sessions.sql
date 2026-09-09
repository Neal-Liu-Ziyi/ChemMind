CREATE TABLE login_sessions (
  token_hash TEXT PRIMARY KEY CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  username TEXT NOT NULL,
  credential_fingerprint TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  renew_after TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX login_sessions_expiry ON login_sessions(expires_at);
