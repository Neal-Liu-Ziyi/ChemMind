-- The account directory belongs to the gateway. Research workspaces have no copy.
DO $$ BEGIN
IF current_schema() = 'public' THEN
 CREATE TABLE IF NOT EXISTS public.user_accounts (
  id UUID PRIMARY KEY,
  username TEXT NOT NULL,
  display_name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'researcher' CHECK (role IN ('admin','researcher')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  workspace_schema TEXT NOT NULL UNIQUE CHECK (workspace_schema = 'public' OR workspace_schema ~ '^workspace_[a-f0-9]{32}$'),
  session_version INTEGER NOT NULL DEFAULT 1,
  legacy_credential BOOLEAN NOT NULL DEFAULT FALSE,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login_at TIMESTAMPTZ
 );
 CREATE UNIQUE INDEX IF NOT EXISTS user_accounts_username_unique ON public.user_accounts(lower(username));
 ALTER TABLE public.login_sessions ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.user_accounts(id);
 CREATE INDEX IF NOT EXISTS login_sessions_user_idx ON public.login_sessions(user_id);
 CREATE TABLE IF NOT EXISTS public.account_events (
  id BIGSERIAL PRIMARY KEY, actor_id UUID, target_id UUID,
  action TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
 );
 CREATE TABLE IF NOT EXISTS public.auth_rate_limits (
  bucket TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires_at TIMESTAMPTZ NOT NULL
 );
END IF;
END $$;
