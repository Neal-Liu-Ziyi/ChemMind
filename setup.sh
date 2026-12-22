#!/usr/bin/env bash

set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ -n "${AUTO_R_INSTALL_ROOT:-}" ]]; then
  INSTALL_ROOT="$AUTO_R_INSTALL_ROOT"
elif [[ "$(uname -s)" == "Linux" ]]; then
  INSTALL_ROOT="/opt/auto-r"
else
  INSTALL_ROOT="/Users/Shared/AutoR"
fi
CONDA_BIN="${AUTO_R_CONDA_BIN:-}"
PYTHON_ENV_MODE="${AUTO_R_PYTHON_ENV_MODE:-$([[ "$(uname -s)" == "Linux" ]] && printf 'venv' || printf 'conda')}"
if [[ "$PYTHON_ENV_MODE" == "venv" ]]; then
  PADDLE_ENV_PREFIX="$INSTALL_ROOT/venvs/autoresearch"
elif [[ "$(uname -s)" == "Darwin" ]]; then
  PADDLE_ENV_PREFIX="$HOME/miniforge3/envs/autoresearch"
else
  PADDLE_ENV_PREFIX="$INSTALL_ROOT/conda/envs/autoresearch"
fi
PADDLE_ASSET_ROOT="$INSTALL_ROOT/paddleocr"
ENV_FILE="$PROJECT_ROOT/.env"
CHECK_ONLY=false

usage() {
  echo "Usage: ./setup.sh [--check]"
  echo "  --check  Validate prerequisites and show managed paths without changing the host."
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --check) CHECK_ONLY=true ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown setup option: $1"; usage; exit 1 ;;
  esac
  shift
done

case "$INSTALL_ROOT" in
  /Users/Shared/AutoR|/Users/Shared/AutoR/*|/opt/auto-r|/opt/auto-r/*) ;;
  *) echo "AUTO_R_INSTALL_ROOT must be under /Users/Shared/AutoR or /opt/auto-r."; exit 1 ;;
esac

find_conda() {
  if [[ -n "$CONDA_BIN" && -x "$CONDA_BIN" ]]; then return 0; fi
  CONDA_BIN="$(command -v conda 2>/dev/null || true)"
  if [[ -x "$CONDA_BIN" ]]; then return 0; fi
  for candidate in \
    "/opt/homebrew/Caskroom/miniforge/base/bin/conda" \
    "/opt/homebrew/bin/conda" \
    "$HOME/miniforge3/bin/conda" \
    "$HOME/mambaforge/bin/conda"; do
    if [[ -x "$candidate" ]]; then CONDA_BIN="$candidate"; return 0; fi
  done
  echo "Miniforge or Conda is required. Install Miniforge and run setup again."
  exit 1
}

require_command() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "$2"
    exit 1
  fi
}

set_env_value() {
  local key="$1"
  local value="$2"
  local temporary
  temporary="$(mktemp "$PROJECT_ROOT/.env.setup.XXXXXX")"
  if [[ -f "$ENV_FILE" ]]; then
    awk -v key="$key" 'index($0, key "=") != 1 { print }' "$ENV_FILE" > "$temporary"
  fi
  printf '%s=%s\n' "$key" "$value" >> "$temporary"
  chmod 600 "$temporary"
  mv "$temporary" "$ENV_FILE"
}

ensure_env_value() {
  local key="$1"
  local value="$2"
  if [[ -f "$ENV_FILE" ]] && awk -v key="$key" 'index($0, key "=") == 1 { found=1 } END { exit found ? 0 : 1 }' "$ENV_FILE"; then
    return 0
  fi
  set_env_value "$key" "$value"
}

if [[ "$PYTHON_ENV_MODE" == "conda" ]]; then
  find_conda
elif [[ "$PYTHON_ENV_MODE" != "venv" ]]; then
  echo "AUTO_R_PYTHON_ENV_MODE must be conda or venv."
  exit 1
fi
require_command node "Node.js 20.19+ is required."
require_command npm "npm is required."
require_command docker "Docker Engine or Docker Desktop is required."
require_command curl "curl is required."
require_command lsof "lsof is required to check which process owns the ChemMind port."
if [[ "$(uname -s)" == "Linux" ]]; then
  require_command bwrap "Bubblewrap is required for isolated Python Workers on Linux. Install the bubblewrap package and run setup again."
  require_command python3 "System Python 3 is required for isolated Python Workers on Linux."
  if [[ "$PYTHON_ENV_MODE" == "venv" ]] && ! python3 -c "import venv, ensurepip" >/dev/null 2>&1; then
    echo "The python3-venv package is required for the managed PaddleOCR environment on Linux."
    exit 1
  fi
fi

if ! node -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit(major > 20 || (major === 20 && minor >= 19) ? 0 : 1)'; then
  echo "Node.js 20.19+ is required; found $(node --version)."
  exit 1
fi

echo "ChemMind setup plan"
echo "  Project: $PROJECT_ROOT"
echo "  Python environment mode: $PYTHON_ENV_MODE"
if [[ "$PYTHON_ENV_MODE" == "conda" ]]; then echo "  Conda: $CONDA_BIN"; fi
echo "  Shared AutoResearch Python environment: $PADDLE_ENV_PREFIX"
echo "  PaddleOCR models: $PADDLE_ASSET_ROOT/models"
echo "  PostgreSQL: Docker service auto-research-chemistry/postgres"
echo "  Node dependencies: $PROJECT_ROOT/node_modules"
echo "  First administrator: configure only when needed"
echo "  Python Worker isolation: npm run verify:worker"

if [[ "$CHECK_ONLY" == "true" ]]; then
  echo "Setup prerequisites are available. No files or environments were changed."
  exit 0
fi

if ! docker info >/dev/null 2>&1; then
  echo "Docker Engine or Docker Desktop is not available to this user. Start Docker or grant the current user Docker access, then run setup again."
  exit 1
fi
if [[ -L "$ENV_FILE" || ( -e "$ENV_FILE" && ! -f "$ENV_FILE" ) ]]; then
  echo "ChemMind setup requires a regular, non-symlink .env file."
  exit 1
fi

mkdir -p "$(dirname "$PADDLE_ENV_PREFIX")" "$PADDLE_ASSET_ROOT"
export CONDA_NUMBER_CHANNEL_NOTICES=0
if [[ "$PYTHON_ENV_MODE" == "venv" ]]; then
  if [[ ! -x "$PADDLE_ENV_PREFIX/bin/python" && -x "$INSTALL_ROOT/venvs/paddleocr/bin/python" ]]; then
    echo "A legacy Python venv already exists. Migrate it to the shared autoresearch runtime before setup; a second environment will not be created."
    exit 1
  fi
  if [[ ! -x "$PADDLE_ENV_PREFIX/bin/python" ]]; then
    python3 -m venv "$PADDLE_ENV_PREFIX"
  fi
  "$PADDLE_ENV_PREFIX/bin/python" -m pip install --upgrade pip setuptools wheel
else
  for legacy_python_prefix in "$INSTALL_ROOT/conda/envs/autoresearch" "$INSTALL_ROOT/conda/envs/paddleocr"; do
    if [[ ! -x "$PADDLE_ENV_PREFIX/bin/python" && -x "$legacy_python_prefix/bin/python" ]]; then
      "$CONDA_BIN" rename --prefix "$legacy_python_prefix" "$PADDLE_ENV_PREFIX" --yes
    fi
  done
  if [[ -x "$PADDLE_ENV_PREFIX/bin/python" ]]; then
    echo "Reusing shared Python environment: $PADDLE_ENV_PREFIX"
  else
    "$CONDA_BIN" env create --prefix "$PADDLE_ENV_PREFIX" --file "$PROJECT_ROOT/environments/autoresearch.yml"
  fi
fi

paddle_python="$PADDLE_ENV_PREFIX/bin/python"
paddle_site_packages="$("$paddle_python" -I -c 'import sysconfig; print(sysconfig.get_paths()["purelib"])')"
AUTO_R_PADDLE_OCR_PYTHON="$paddle_python" \
AUTO_R_PADDLE_OCR_SITE_PACKAGES="$paddle_site_packages" \
AUTO_R_PADDLE_OCR_INSTALL_ROOT="$PADDLE_ASSET_ROOT" \
AUTO_R_PADDLE_OCR_INSTALL_MODE=environment \
  "$PROJECT_ROOT/install-paddleocr-worker.sh"

cd "$PROJECT_ROOT"
npm ci
docker compose up -d --wait --wait-timeout 45 postgres

set_env_value "AUTO_R_PADDLE_OCR_PYTHON" "$paddle_python"
set_env_value "AUTO_R_PADDLE_OCR_SITE_PACKAGES" "$paddle_site_packages"
set_env_value "AUTO_R_PADDLE_OCR_MODEL_ROOT" "$PADDLE_ASSET_ROOT/models"
set_env_value "AUTO_R_PYTHON_EXECUTABLE" "$paddle_python"
ensure_env_value "AUTO_R_ENABLE_PADDLE_OCR" "true"
ensure_env_value "AUTO_R_ENABLE_MODEL_ADAPTER" "true"
ensure_env_value "AUTO_R_ENABLE_ONLINE_LITERATURE" "true"
ensure_env_value "OLLAMA_EMBEDDING_BASE_URL" "http://127.0.0.1:11434"
ensure_env_value "OLLAMA_EMBEDDING_MODEL" "qwen3-embedding:0.6b"
ensure_env_value "OLLAMA_EMBEDDING_DIMENSIONS" "1024"
ensure_env_value "AUTO_R_ENABLE_OLLAMA_EMBEDDINGS" "true"
ensure_env_value "AUTO_R_ENABLE_DENSE_MANIFEST_SELECTION" "true"
ensure_env_value "AUTO_R_ENABLE_PYTHON_WORKERS" "true"

# Match start.sh: the exported database URL or the API's local Compose default.
DATABASE_URL="${DATABASE_URL:-}" node --env-file=.env scripts/setup-admin.mjs
npm run verify:worker

echo "ChemMind setup completed."
echo "  Installed production capabilities are enabled; exact evaluation, deployment, permission and researcher gates still apply."
echo "  Start the application with: ./start.sh"
