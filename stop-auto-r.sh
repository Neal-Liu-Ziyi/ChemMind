#!/usr/bin/env bash

set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUNTIME_DIR="$PROJECT_ROOT/runtime"
PID_FILE="$RUNTIME_DIR/.auto-r.pid"

is_auto_r_process() {
  local process_id="$1"
  local process_command
  local process_cwd

  process_command="$(ps -p "$process_id" -o command= 2>/dev/null || true)"
  process_cwd="$(lsof -a -p "$process_id" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -n 1)"

  [[ "$process_cwd" == "$PROJECT_ROOT" ]] &&
    [[ "$process_command" == *"apps/api/src/server.mjs"* || "$process_command" == *"$PROJECT_ROOT/server.mjs"* ]]
}

stop_app_process() {
  local process_id="$1"

  if ! kill -0 "$process_id" 2>/dev/null; then
    return 0
  fi

  if ! is_auto_r_process "$process_id"; then
    echo "PID ${process_id} does not belong to this ChemMind workspace, so it was not stopped."
    return 1
  fi

  echo "Stopping ChemMind (PID ${process_id})..."
  kill "$process_id"

  for _ in {1..400}; do
    if ! kill -0 "$process_id" 2>/dev/null; then
      return 0
    fi
    sleep 0.1
  done

  echo "ChemMind did not exit in time. Forcing the confirmed project process to stop..."
  kill -9 "$process_id"
}

app_stopped=false

if [[ -f "$PID_FILE" ]]; then
  recorded_pid="$(tr -cd '0-9' < "$PID_FILE")"
  if [[ -n "$recorded_pid" ]] && kill -0 "$recorded_pid" 2>/dev/null; then
    if stop_app_process "$recorded_pid"; then
      app_stopped=true
    fi
  fi
  rm -f "$PID_FILE"
fi

listener_pids="$(lsof -tiTCP -sTCP:LISTEN 2>/dev/null | sort -u || true)"
for listener_pid in $listener_pids; do
  if is_auto_r_process "$listener_pid"; then
    stop_app_process "$listener_pid"
    app_stopped=true
  fi
done

if [[ "$app_stopped" == "true" ]]; then
  echo "ChemMind web and API service stopped."
else
  echo "ChemMind web and API service was not running."
fi

if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  cd "$PROJECT_ROOT"
  docker compose stop postgres >/dev/null
  echo "ChemMind PostgreSQL stopped. Stored research data was preserved."
else
  echo "Docker Desktop is not running; the PostgreSQL container is already unavailable."
fi

echo "ChemMind is stopped. Run ./start-auto-r.sh to start it again."
