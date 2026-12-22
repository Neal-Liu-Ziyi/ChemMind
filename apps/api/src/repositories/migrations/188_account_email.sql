-- Historical contact addresses are not proof of ownership. Preserve them without
-- claiming uniqueness until the owner completes email verification.
DO $$ BEGIN
IF current_schema() = 'public' THEN
 ALTER TABLE public.user_accounts ADD COLUMN IF NOT EXISTS verified_email TEXT;
 ALTER TABLE public.user_accounts ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;
 CREATE UNIQUE INDEX IF NOT EXISTS user_accounts_verified_email_unique ON public.user_accounts(lower(verified_email)) WHERE verified_email IS NOT NULL;
 CREATE TABLE IF NOT EXISTS public.account_email_tokens (
  token_hash TEXT PRIMARY KEY,
  purpose TEXT NOT NULL CHECK (purpose IN ('register','bind','reset')),
  user_id UUID REFERENCES public.user_accounts(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  session_version INTEGER,
  payload JSONB NOT NULL DEFAULT '{}',
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
 );
 CREATE INDEX IF NOT EXISTS account_email_tokens_expiry ON public.account_email_tokens(expires_at);
END IF;
END $$;
