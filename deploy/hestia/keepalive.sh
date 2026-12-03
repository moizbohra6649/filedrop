#!/usr/bin/env bash
# Keeps FileDrop running without root. Add it in Hestia panel → Cron Jobs, every minute:
#     bash /home/<you>/filedrop/deploy/hestia/keepalive.sh
# It starts the app when it is not running (after a crash or a server reboot) and does nothing otherwise.
#
#   keepalive.sh            start if not running
#   keepalive.sh --restart  stop, then start (after an update)
#   keepalive.sh --stop     stop
set -uo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
CONF="$APP_DIR/.deploy.conf"
[ -f "$CONF" ] || { echo "Not installed yet: run deploy/hestia/install-user.sh first." >&2; exit 1; }
# shellcheck disable=SC1090
. "$CONF" # PORT, NODE_BIN

mkdir -p "$APP_DIR/run" "$APP_DIR/logs"
PID_FILE="$APP_DIR/run/filedrop.pid"
LOG="$APP_DIR/logs/filedrop.log"

# one keepalive at a time (cron runs every minute)
exec 9>"$APP_DIR/run/keepalive.lock"
flock -w 30 9 || exit 0

running() {
  local pid
  pid="$(cat "$PID_FILE" 2>/dev/null)" || return 1
  [ -n "$pid" ] && grep -qa "scripts/start.mjs" "/proc/$pid/cmdline" 2>/dev/null
}

stop_app() {
  running || return 0
  local pid
  pid="$(cat "$PID_FILE")"
  kill "$pid" 2>/dev/null
  for _ in $(seq 1 20); do
    running || break
    sleep 0.5
  done
  running && kill -9 "$pid" 2>/dev/null
  rm -f "$PID_FILE"
  echo "$(date '+%F %T') stopped FileDrop (pid $pid)" >>"$LOG"
}

case "${1:-}" in
  --stop)
    stop_app
    exit 0
    ;;
  --restart) stop_app ;;
esac

if ! running; then
  # keep the log from growing forever (~50 MB, one old copy)
  if [ -f "$LOG" ] && [ "$(stat -c %s "$LOG")" -gt 52428800 ]; then mv -f "$LOG" "$LOG.1"; fi
  cd "$APP_DIR" || exit 1
  NODE_ENV=production PORT="$PORT" HOSTNAME=127.0.0.1 nohup "$NODE_BIN" scripts/start.mjs >>"$LOG" 2>&1 9>&- &
  echo $! >"$PID_FILE"
  echo "$(date '+%F %T') started FileDrop (pid $!)" >>"$LOG"
fi
