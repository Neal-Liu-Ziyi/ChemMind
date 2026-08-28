#!/usr/bin/env bash

set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
NODE_BIN="${NODE_BIN:-$(command -v node 2>/dev/null || true)}"

if [[ -z "$NODE_BIN" ]]; then
  echo "Node.js 20+ is required to verify the Python Worker Sandbox."
  exit 1
fi

cd "$PROJECT_ROOT"
exec "$NODE_BIN" "$PROJECT_ROOT/scripts/verify-python-worker-sandbox.mjs"
