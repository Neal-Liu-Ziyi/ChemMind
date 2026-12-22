# Local Setup

## Requirements

| Platform | Requirements |
| --- | --- |
| All | Git, Node.js 20.19+ with npm, curl, lsof and Docker with Compose supporting `up --wait --wait-timeout` |
| macOS | Miniforge or Conda |
| Linux | Python 3, `python3-venv` and Bubblewrap |

Your account must have access to the repository and permission to use Docker.

## Install and Start

```bash
git clone https://github.com/Neal-Liu-Ziyi/ChemMind.git
cd ChemMind
./setup.sh
```

Setup installs the Node dependencies, prepares PaddleOCR, waits for PostgreSQL, configures the administrator if needed and verifies Python Worker isolation on macOS and Linux. It writes local runtime paths to the ignored `.env`. Let setup create the local configuration; `.env.example` is a reference, not a portable configuration to copy unchanged.

## First administrator

On a **new installation**, `./setup.sh` asks for a username and a password twice (hidden input). Use 3–48 letters, digits, dots, underscores or hyphens for the username, starting with a letter or digit. The password must contain 16–256 characters, including uppercase and lowercase letters, a number and a symbol. Setup saves the username and a password hash in `.env` (owner-only access). There are no built-in credentials.

**Upgrading:** setup checks the original workspace account without modifying the database. It skips credentials managed in the application and reuses valid settings. If the legacy account still requires a password change, retain its username and choose a new password. Correct any invalid or stale hash before continuing. The API applies initial credentials on startup.

**Unattended installation only:** provide `AUTO_R_LOGIN_USERNAME` and `AUTO_R_LOGIN_PASSWORD_HASH` in a protected `.env` or export them for both setup and startup. To generate the 64-character hash from a terminal, run:

```bash
bash -c 'IFS= read -rs -p "Administrator password: " pw && printf "%s" "$pw" | node deploy/public/hash-login-password.mjs'
```

Never store the plaintext password or commit `.env`. Without a terminal, missing initial credentials stop setup.

## Start the platform

```bash
./start.sh
```

Open [localhost:4173](http://localhost:4173/) and sign in with your username and original password. The startup script builds the web app, applies database migrations and starts the local server. PostgreSQL uses `127.0.0.1:54329`. For self-registration and password recovery, configure [email delivery](account-email.md).

## Connect a Model Provider

As an administrator, open **Settings → Model API** and enter:

- The exact HTTPS base URL required by your provider.
- A model name supported by that provider.
- Your API key.

Select **Check connection**, then **Save settings**. Run `./start.sh` again, reopen **Settings → Model API**, and select **Check connection** to confirm that the chat model is ready. A successful check of unsaved settings does not make them active. The check sends a short probe and may incur provider charges.

Settings are saved locally with restricted file permissions. A blank key field retains the existing credential; changing the provider URL requires a new key. Explicit environment overrides take precedence over saved settings. Provider settings apply to the local workspace, rather than separately to each user of a shared server.

### Optional Credential Files

The launcher never chooses a model or provider URL from a key. Set both `MODELING_AI_BASE_URL` and `MODELING_AI_MODEL` before using an existing macOS Keychain credential or key file. For live provider evaluation scripts, separately set `CHEMMIND_EVALUATION_BASE_URL` to the exact HTTPS endpoint you approve. Offline replay does not need a destination.

If the configured Keychain item is unavailable, the startup script can read these ignored files from the repository root:

- `openai_key.txt`: the key for your configured OpenAI-compatible provider.
- `google_scholar_key.txt`: a SerpApi key for its Google Scholar search service.

Create only the files you need, restrict access with `chmod 600`, and enter exactly one non-empty line in each using a local text editor. Do not commit credential files. The startup script accepts regular files only and loads their values into the server process.

## Optional Literature Services

Google Scholar search uses the third-party SerpApi service. OpenAlex credentials and an Unpaywall contact email can also be configured for literature discovery. These services do not provide access to subscription-only full text. See [literature acquisition](literature-acquisition.md) for provider configuration and source handling.

Local embeddings and OCR have additional model/runtime requirements. See [Python runtime](python-runtime.md) and [server deployment](../deploy/public/README.md) when configuring those components or a shared host.

## Troubleshooting

| Issue | Action |
| --- | --- |
| Missing prerequisite or unexpected managed path | Run `./setup.sh --check`; this checks commands and paths without changing the host. |
| Database cannot start | Confirm Docker is running and your account can use it. The setup check does not verify Docker daemon availability. |
| Python Worker check fails or expires | Fix the reported issue and run `npm run verify:worker` in a terminal on the target host. [Isolation checks](worker-protocol.md#current-slice) expire after 30 days or when the verified runtime or source changes. |
| Model settings are saved but inactive | Restart with `./start.sh` and check for environment overrides. |
| Provider check fails | Confirm the exact base URL, model name and key, then retry **Check connection**. |
| Need to stop the workspace | Run `./stop.sh`; uploaded files and the database volume are retained. |

For automated checks, see [test documentation](../tests/README.md). Database and optional-adapter tests require their corresponding services.
