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
  echo "Node.js is required to run Auto R. Install Node.js 20+ and try again."
  exit 1
fi

mkdir -p "$RUNTIME_DIR"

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

  echo "Stopping the previous Auto R service (PID ${process_id})..."
  kill "$process_id"

  for _ in {1..20}; do
    if ! kill -0 "$process_id" 2>/dev/null; then
      return 0
    fi
    sleep 0.1
  done

  echo "The previous service did not exit in time. Forcing the confirmed Auto R process to stop..."
  kill -9 "$process_id"
}

if [[ -f "$PID_FILE" ]]; then
  previous_pid="$(tr -cd '0-9' < "$PID_FILE")"
  if [[ -n "$previous_pid" ]] && kill -0 "$previous_pid" 2>/dev/null; then
    if is_auto_r_process "$previous_pid"; then
      stop_process "$previous_pid"
    else
      echo "Ignoring a stale Auto R PID record (${previous_pid}); that process was not stopped."
    fi
  fi
  rm -f "$PID_FILE"
fi

port_pid="$(lsof -tiTCP:"$PORT" -sTCP:LISTEN 2>/dev/null | head -n 1 || true)"
if [[ -n "$port_pid" ]]; then
  stop_process "$port_pid"
fi

echo "Starting Auto R..."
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

for _ in {1..30}; do
  if curl -fsS "http://127.0.0.1:$PORT/api/state" >/dev/null 2>&1; then
    echo "Auto R started successfully."
    echo "Open Command Center: http://localhost:$PORT/v2/"
    echo "Research Workspace: http://localhost:$PORT/v2/workspace"
    echo "Database: PostgreSQL on 127.0.0.1:54329"
    echo "Log: $LOG_FILE"
    echo "Stop: ./stop-auto-r.sh"
    exit 0
  fi

  if ! kill -0 "$new_pid" 2>/dev/null; then
    echo "Auto R failed to start. Check the log: $LOG_FILE"
    rm -f "$PID_FILE"
    exit 1
  fi

  sleep 0.2
done

echo "Startup timed out. Check the log: $LOG_FILE"
exit 1
