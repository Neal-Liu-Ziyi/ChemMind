# Local Setup

## Requirements

| Platform | Requirements |
| --- | --- |
| All | Git, Node.js 20.19+ with npm, curl, and a running Docker installation with Compose |
| macOS | Miniforge or Conda |
| Linux | Python 3, `python3-venv` and Bubblewrap |

Your account must have access to the repository and permission to use Docker.

## Install and Start

```bash
git clone https://github.com/Neal-Liu-Ziyi/ChemMind.git
cd ChemMind
./setup-auto-r.sh
```

Setup installs the Node dependencies, prepares the managed PaddleOCR environment and models, starts PostgreSQL, and writes local runtime paths to the ignored `.env`. It can be rerun. Let setup create the local configuration; `.env.example` is a reference, not a portable configuration to copy unchanged.

## First administrator

For a **new installation**, choose an administrator username and password before starting the API. There are no built-in credentials. Use 3–48 letters, digits, dots, underscores or hyphens, starting with a letter or digit. A missing or invalid initial credential stops startup before the server listens.

**Upgrading:** if the original administrator still uses the former default password, change it in the running application before upgrading or configure a fresh hash as described below. Preserve the existing username. An account whose password was changed in the application is not reset by these settings.

From the repository root, run the following command. It prompts for a password without echoing it and prints a hash. Use at least 16 characters, including uppercase and lowercase letters, a number and a symbol.

```bash
bash -c 'IFS= read -rs -p "Administrator password: " pw && printf "%s" "$pw" | node deploy/public/hash-login-password.mjs'
```

In the local `.env` file, set `AUTO_R_LOGIN_USERNAME` to your chosen username and `AUTO_R_LOGIN_PASSWORD_HASH` to the 64-character hash. Do not store the plaintext password or commit `.env`.

```bash
./start-auto-r.sh
```

Open [localhost:4173](http://localhost:4173/) and sign in with your username and original password. The startup script builds the web app, applies database migrations and starts the local server. PostgreSQL uses `127.0.0.1:54329`. For self-registration and password recovery, configure [email delivery](account-email.md).

## Connect a Model Provider

As an administrator, open **Settings → Model API** and enter:

- The exact HTTPS base URL required by your provider.
- A model name supported by that provider.
- Your API key.

Select **Check connection**, then **Save settings**. Run `./start-auto-r.sh` again, reopen **Settings → Model API**, and select **Check connection** to confirm that the chat model is ready. A successful check of unsaved settings does not make them active. The check sends a short probe and may incur provider charges.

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
| Missing prerequisite or unexpected managed path | Run `./setup-auto-r.sh --check`; this checks commands and paths without changing the host. |
| Database cannot start | Confirm Docker is running and your account can use it. The setup check does not verify Docker daemon availability. |
| Model settings are saved but inactive | Restart with `./start-auto-r.sh` and check for environment overrides. |
| Provider check fails | Confirm the exact base URL, model name and key, then retry **Check connection**. |
| Need to stop the workspace | Run `./stop-auto-r.sh`; uploaded files and the database volume are retained. |

For automated checks, see [test documentation](../tests/README.md). Database and optional-adapter tests require their corresponding services.
