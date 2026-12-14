#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "Starting AgentProof Backend (:4000) and Frontend (:5173)..."
(cd "$ROOT_DIR/source/backend" && npm run dev) &
BACK_PID=$!

(cd "$ROOT_DIR/source/frontend" && npm run dev) &
FRONT_PID=$!

trap 'kill $BACK_PID $FRONT_PID 2>/dev/null || true' EXIT
wait
