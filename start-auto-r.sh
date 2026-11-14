#!/usr/bin/env bash

set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUNTIME_DIR="$PROJECT_ROOT/runtime"
PID_FILE="$RUNTIME_DIR/.auto-r.pid"
LOG_FILE="$RUNTIME_DIR/auto-r.log"
PORT="${PORT:-4173}"
SERVER_FILE="$PROJECT_ROOT/apps/api/src/server.mjs"
DATABASE_URL="${DATABASE_URL:-postgresql://auto_r:auto_r_local@127.0.0.1:54329/auto_r}"
NODE_BIN="${NODE_BIN:-$(command -v node 2>/dev/null || true)}"

if [[ -z "$NODE_BIN" ]]; then
  for candidate in \
    "/opt/homebrew/opt/node@24/bin/node" \
    "/opt/homebrew/bin/node" \
    "/usr/local/bin/node" \
    "/usr/bin/node"; do
    if [[ -x "$candidate" ]]; then
      NODE_BIN="$candidate"
      break
    fi
  done
fi

if [[ -z "$NODE_BIN" ]]; then
  echo "Node.js is required to run ChemMind. Install Node.js 20+ and try again."
  exit 1
fi

mkdir -p "$RUNTIME_DIR"

config_value() {
  local key="$1"
  local fallback="${2:-}"
  local inherited="${!key:-}"
  local stored=""

  if [[ -n "$inherited" ]]; then
    printf '%s' "$inherited"
    return 0
  fi
  if [[ -f "$PROJECT_ROOT/.env" ]]; then
    stored="$(awk -v key="$key" 'index($0, key "=") == 1 { print substr($0, length(key) + 2); exit }' "$PROJECT_ROOT/.env")"
  fi
  printf '%s' "${stored:-$fallback}"
}

has_keychain_credential() {
  local service="$1"
  local account="$2"
  [[ "$(uname -s)" == "Darwin" ]] \
    && command -v security >/dev/null 2>&1 \
    && [[ -n "$service" && -n "$account" ]] \
    && security find-generic-password -a "$account" -s "$service" >/dev/null 2>&1
}

LOCAL_CREDENTIAL_VALUE=""
load_local_credential_file() {
  local file_path="$1"
  local credential_label="$2"
  local nonempty_lines

  [[ -e "$file_path" ]] || return 1
  if [[ -L "$file_path" || ! -f "$file_path" ]]; then
    echo "$credential_label fallback must be a regular non-symlink file: $file_path"
    exit 1
  fi
  nonempty_lines="$(awk 'NF { count += 1 } END { print count + 0 }' "$file_path")"
  if [[ "$nonempty_lines" != "1" ]]; then
    echo "$credential_label fallback must contain exactly one non-empty line: $file_path"
    exit 1
  fi
  chmod 600 "$file_path"
  LOCAL_CREDENTIAL_VALUE="$(LC_ALL=C tr -d '\r\n' < "$file_path")"
  if [[ -z "$LOCAL_CREDENTIAL_VALUE" || "$LOCAL_CREDENTIAL_VALUE" =~ [[:space:]] ]]; then
    echo "$credential_label fallback contains whitespace or is empty: $file_path"
    exit 1
  fi
  return 0
}

load_local_credential_fallbacks() {
  local model_key
  local model_service
  local model_account
  local model_available=false
  local scholar_key
  local scholar_service
  local scholar_reference
  local scholar_account
  local scholar_file=""

  model_key="$(config_value MODELING_AI_API_KEY)"
  model_service="$(config_value MODELING_AI_KEYCHAIN_SERVICE 'AutoResearch-Chemistry.ModelProvider')"
  model_account="$(config_value MODELING_AI_KEYCHAIN_ACCOUNT 'AutoResearch-Chemistry')"
  if [[ -n "$model_key" ]] || has_keychain_credential "$model_service" "$model_account"; then
    model_available=true
  elif load_local_credential_file "$PROJECT_ROOT/openai_key.txt" "OpenAI-compatible Provider key"; then
    export MODELING_AI_API_KEY="$LOCAL_CREDENTIAL_VALUE"
    model_available=true
    echo "Using the ignored openai_key.txt fallback for this ChemMind process."
  fi
  if [[ "$model_available" == "true" ]]; then
    if [[ -z "$(config_value MODELING_AI_BASE_URL)" ]]; then
      export MODELING_AI_BASE_URL="https://model-provider.invalid"
    fi
    if [[ -z "$(config_value MODELING_AI_MODEL)" ]]; then
      export MODELING_AI_MODEL="gpt-5.6-terra"
    fi
  fi

  scholar_key="$(config_value SCHOLARLY_GOOGLE_SCHOLAR_API_KEY)"
  scholar_service="$(config_value AUTO_R_TOOL_VAULT_KEYCHAIN_SERVICE 'AutoResearch-Chemistry Tool Vault')"
  scholar_reference="$(config_value SCHOLARLY_GOOGLE_SCHOLAR_CREDENTIAL_REF)"
  scholar_account="${scholar_reference#vault://}"
  [[ -n "$scholar_reference" ]] || scholar_account="serpapi/google-scholar"
  if [[ -n "$scholar_key" ]]; then
    export SCHOLARLY_GOOGLE_SCHOLAR_CREDENTIAL_REF="vault://serpapi/google-scholar"
  elif has_keychain_credential "$scholar_service" "$scholar_account" \
    || { [[ "$scholar_account" == "serpapi/google-scholar" ]] && has_keychain_credential "$scholar_service" "serpapi-google-scholar"; }; then
    [[ -n "$scholar_reference" ]] || export SCHOLARLY_GOOGLE_SCHOLAR_CREDENTIAL_REF="vault://serpapi/google-scholar"
  else
    if [[ -e "$PROJECT_ROOT/google_scholar_key.txt" ]]; then
      scholar_file="$PROJECT_ROOT/google_scholar_key.txt"
    elif [[ -e "$PROJECT_ROOT/googla_scholar_key.txt" ]]; then
      scholar_file="$PROJECT_ROOT/googla_scholar_key.txt"
    fi
    if [[ -n "$scholar_file" ]] && load_local_credential_file "$scholar_file" "Google Scholar SerpApi key"; then
      export SCHOLARLY_GOOGLE_SCHOLAR_API_KEY="$LOCAL_CREDENTIAL_VALUE"
      export SCHOLARLY_GOOGLE_SCHOLAR_CREDENTIAL_REF="vault://serpapi/google-scholar"
      echo "Using the ignored $(basename "$scholar_file") fallback for this ChemMind process."
    fi
  fi
  LOCAL_CREDENTIAL_VALUE=""
}

load_local_credential_fallbacks

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is required to run the local PostgreSQL database. Install Docker Desktop and try again."
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  echo "Docker Desktop is not running. Start Docker Desktop, wait until it is ready, then run ./start-auto-r.sh again."
  exit 1
fi

is_auto_r_process() {
  local process_id="$1"
  local process_command
  local process_cwd

  process_command="$(ps -p "$process_id" -o command= 2>/dev/null || true)"
  process_cwd="$(lsof -a -p "$process_id" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -n 1)"

  [[ "$process_cwd" == "$PROJECT_ROOT" ]] &&
    [[ "$process_command" == *"apps/api/src/server.mjs"* || "$process_command" == *"$PROJECT_ROOT/server.mjs"* ]]
}

stop_process() {
  local process_id="$1"

  if ! kill -0 "$process_id" 2>/dev/null; then
    return 0
  fi

  if ! is_auto_r_process "$process_id"; then
    echo "Port ${PORT} is in use by another program. Startup was cancelled to avoid stopping an unrelated process."
    echo "Process using the port: PID ${process_id}"
    exit 1
  fi

  echo "Stopping the previous ChemMind service (PID ${process_id})..."
  kill "$process_id"

  for _ in {1..400}; do
    if ! kill -0 "$process_id" 2>/dev/null; then
      return 0
    fi
    sleep 0.1
  done

  echo "The previous service did not exit in time. Forcing the confirmed ChemMind process to stop..."
  kill -9 "$process_id"
}

if [[ -f "$PID_FILE" ]]; then
  previous_pid="$(tr -cd '0-9' < "$PID_FILE")"
  if [[ -n "$previous_pid" ]] && kill -0 "$previous_pid" 2>/dev/null; then
    if is_auto_r_process "$previous_pid"; then
      stop_process "$previous_pid"
    else
      echo "Ignoring a stale ChemMind PID record (${previous_pid}); that process was not stopped."
    fi
  fi
  rm -f "$PID_FILE"
fi

port_pid="$(lsof -tiTCP:"$PORT" -sTCP:LISTEN 2>/dev/null | head -n 1 || true)"
if [[ -n "$port_pid" ]]; then
  stop_process "$port_pid"
fi

echo "Starting ChemMind..."
cd "$PROJECT_ROOT"
docker compose up -d postgres >/dev/null

database_ready=false
for _ in {1..40}; do
  if docker compose exec -T postgres pg_isready -U auto_r -d auto_r >/dev/null 2>&1; then
    database_ready=true
    break
  fi
  sleep 0.5
done

if [[ "$database_ready" != "true" ]]; then
  echo "PostgreSQL did not become ready. Run: docker compose logs postgres"
  exit 1
fi

export DATABASE_URL PORT
echo "Building the V2 React workspace..."
npm run build:web:clean >/dev/null
nohup "$NODE_BIN" --env-file-if-exists="$PROJECT_ROOT/.env" "$SERVER_FILE" >> "$LOG_FILE" 2>&1 &
new_pid="$!"
echo "$new_pid" > "$PID_FILE"

for _ in {1..120}; do
  if ! kill -0 "$new_pid" 2>/dev/null; then
    echo "ChemMind failed to start. Check the log: $LOG_FILE"
    rm -f "$PID_FILE"
    exit 1
  fi

  listener_pid="$(lsof -tiTCP:"$PORT" -sTCP:LISTEN 2>/dev/null | head -n 1 || true)"
  if [[ "$listener_pid" == "$new_pid" ]] \
    && curl -fsS "http://127.0.0.1:$PORT/api/auth/session" >/dev/null 2>&1; then
    echo "ChemMind started successfully."
    echo "Open Command Center: http://localhost:$PORT/v2/"
    echo "Research Workspace: http://localhost:$PORT/v2/workspace"
    echo "Database: PostgreSQL on 127.0.0.1:54329"
    echo "Log: $LOG_FILE"
    echo "Stop: ./stop-auto-r.sh"
    exit 0
  fi

  sleep 0.5
done

echo "Startup timed out. Check the log: $LOG_FILE"
exit 1
