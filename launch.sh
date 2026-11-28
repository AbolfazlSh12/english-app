#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
PORT="${AIR_ENGLISH_PORT:-47831}"
URL="http://127.0.0.1:${PORT}"
PID_FILE="${APP_DIR}/data/server.pid"
LOG_FILE="${APP_DIR}/data/server.log"

mkdir -p "${APP_DIR}/data"

is_running() {
  python3 -c "import urllib.request, sys
try:
    r = urllib.request.urlopen('${URL}/api/health', timeout=0.6)
    sys.exit(0 if r.status == 200 else 1)
except Exception:
    sys.exit(1)
" 2>/dev/null
}

if [[ "${1:-}" == "--stop" ]]; then
  if [[ -f "${PID_FILE}" ]]; then
    kill "$(cat "${PID_FILE}")" 2>/dev/null || true
    rm -f "${PID_FILE}"
  fi
  pkill -f "AirEnglish/backend/server.py" 2>/dev/null || true
  echo "AirEnglish server stopped."
  exit 0
fi

if [[ "${1:-}" == "--server-only" ]]; then
  exec python3 "${APP_DIR}/backend/server.py" "${PORT}"
fi

if ! is_running; then
  nohup python3 "${APP_DIR}/backend/server.py" "${PORT}" >"${LOG_FILE}" 2>&1 &
  echo $! >"${PID_FILE}"

  for _ in {1..30}; do
    if is_running; then
      break
    fi
    sleep 0.1
  done
fi

if [[ "${1:-}" == "--no-window" ]]; then
  echo "AirEnglish server is running at ${URL}"
  exit 0
fi

if command -v google-chrome >/dev/null 2>&1; then
  nohup google-chrome --app="${URL}" --class="AirEnglish" >/dev/null 2>&1 &
elif command -v chromium >/dev/null 2>&1; then
  nohup chromium --app="${URL}" --class="AirEnglish" >/dev/null 2>&1 &
else
  xdg-open "${URL}" >/dev/null 2>&1 &
fi
