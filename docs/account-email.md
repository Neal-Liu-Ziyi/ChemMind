# Account email verification and recovery

ChemMind requires email ownership verification before creating new accounts. The initial form collects a username, display name and email; the emailed link opens a page where the recipient chooses their own password. A request made by someone else cannot preselect the new owner's password.

## User flows

- **Register:** login page → Create account → Send verification email → open link → set password → sign in. Registration links expire after 30 minutes. Submit again using Send again if necessary.
- **Bind or replace email:** Your account → Profile → Email binding → enter the destination email and current password → confirm the emailed link. The existing binding remains effective until confirmation. Confirmation revokes browser sessions; sign in again.
- **Forgot password:** login page → Forgot password → enter a verified email → follow the link → set a new password. Reset links expire after 15 minutes. Successful recovery revokes prior browser sessions and outstanding links.
- **Existing users:** login and research data are preserved. Historical contact emails are retained as unverified. They cannot be used for password recovery until verified. This avoids assigning ownership to old, potentially duplicated contact addresses.

One normalized, verified email can belong to one account, enforced by a database unique index even under concurrent requests. Case and surrounding spaces are normalized; provider-specific aliases such as `+lab` and dots are not merged. Duplicate historical contact addresses remain visible, but only one account can verify a particular address. Administrators can still reset passwords as before.

## Deployment configuration

Set these values in the deployment's private `.env` file (never commit credentials):

```dotenv
CHEMMIND_PUBLIC_URL=https://chem.example.org
CHEMMIND_SMTP_HOST=smtp.example.org
CHEMMIND_SMTP_PORT=587
CHEMMIND_SMTP_USER=accounts@example.org
CHEMMIND_SMTP_PASSWORD=provider-app-password
CHEMMIND_MAIL_FROM=ChemMind <accounts@example.org>
```

Use the provider's application password or SMTP credentials. Port 465 uses implicit TLS; other ports require STARTTLS. The sender must be authorized by the provider. `CHEMMIND_PUBLIC_URL` is a trusted fixed origin used to build links, never the browser-supplied Host header. HTTPS is required except for localhost testing. A localhost link only works on the computer running ChemMind; external researchers need a reachable HTTPS platform URL. Restart the API after changing configuration.

Without mail configuration, existing accounts can sign in and use administrator recovery. New registration and email recovery display an explicit configuration error; the platform does not silently bypass verification or report that it sent mail. SMTP acceptance does not guarantee inbox delivery; verify a real recipient after configuration and check the spam folder if needed.

## Implementation and verification

Migration `188_account_email.sql` adds verified ownership and expiring token records in the gateway's public schema. Only token digests are stored. Raw links are delivered by email, not returned through APIs or logged by the mailer. Tokens appear in URL fragments and the browser immediately removes them from its address bar. GET requests do not consume tokens, so email-scanner previews do not complete actions.

Bound-account links include the account session version. Password changes, administrator resets and permission changes invalidate earlier links. Token completion uses transactions and account/email locks; failures roll back without consuming a valid link. Profile updates cannot modify email directly. Public registration and recovery acknowledgements do not reveal whether an email is already bound. Email requests have database-backed per-IP and per-address limits. SMTP failures are sanitized.

Validation commands:

```sh
node --test apps/api/test/auth-service.test.mjs apps/api/test/account-mailer.test.mjs
RUN_CHAT_DATABASE_TESTS=1 RUN_ACCOUNT_BROWSER_TESTS=1 node --test tests/account-email-integration.test.mjs
npm run build:web
```

The integration suite creates and removes a dedicated database, runs real account/session/token repositories and HTTP routes, and captures outgoing email through an injected test mailer. Browser tests exercise the actual account components with those routes at desktop and mobile sizes. These tests do not claim delivery through a real email provider.
