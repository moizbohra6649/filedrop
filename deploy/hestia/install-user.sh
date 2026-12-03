#!/usr/bin/env bash
# FileDrop — install or update WITHOUT root, as your own Linux user
# (for example on a HestiaCP server where you can log in with SSH but have no sudo).
#
#   First install:  bash deploy/hestia/install-user.sh files.example.com you@example.com [port]
#   Update:         bash deploy/hestia/install-user.sh
#
# The app goes to ~/filedrop and listens only on 127.0.0.1:<port> (default 3210). If the server has
# no Node.js 20.9+, Node.js 22 is downloaded into ~/.filedrop-node. For the domain to reach the app,
# Hestia's Nginx must forward it to that port. See DEPLOY-HESTIA.md (a one-time step for the admin).
set -Eeuo pipefail

APP_DIR="$HOME/filedrop"
NODE_DIR="$HOME/.filedrop-node"
SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
CONF="$APP_DIR/.deploy.conf" # remembers domain, email, port, node for updates and keepalive.sh

log() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }
trap 'printf "\n\033[1;31mERROR: the step above failed (install-user.sh line %s). Your data was not touched; fix the problem and run the script again.\033[0m\n" "$LINENO" >&2' ERR

[ "$(uname -s)" = "Linux" ] || die "Run this on the Linux server (after logging in with ssh), not on your own computer."
[ -f "$SRC_DIR/package.json" ] && [ -f "$SRC_DIR/scripts/start.mjs" ] || die "Run this from the unpacked FileDrop folder."

ARG_DOMAIN="${1:-}"
ARG_EMAIL="${2:-}"
ARG_PORT="${3:-}"
DOMAIN=""
EMAIL=""
PORT=""
NODE_BIN=""
# shellcheck disable=SC1090
[ -f "$CONF" ] && . "$CONF"
DOMAIN="${ARG_DOMAIN:-$DOMAIN}"
EMAIL="${ARG_EMAIL:-$EMAIL}"
PORT="${ARG_PORT:-${PORT:-3210}}"
[[ "$DOMAIN" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,}$ ]] ||
  die "Give your domain and email, e.g.:  bash deploy/hestia/install-user.sh files.example.com you@example.com"
[[ "$EMAIL" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || die "Give a valid email (it becomes the admin login)."
[[ "$PORT" =~ ^[0-9]+$ ]] && [ "$PORT" -ge 1024 ] && [ "$PORT" -le 65535 ] || die "The port must be a number from 1024 to 65535."

FIRST_INSTALL=0
[ -f "$APP_DIR/.env" ] || FIRST_INSTALL=1

# ── 1. Node.js ≥ 20.9 (Next.js 16 needs it) — downloaded into your home folder if missing ─────────────
node_ok() {
  local bin="$1" v major minor
  [ -n "$bin" ] && [ -x "$bin" ] || return 1
  v="$("$bin" -v 2>/dev/null | tr -d v)" || return 1
  major="${v%%.*}"
  minor="$(echo "$v" | cut -d. -f2)"
  [[ "$major" =~ ^[0-9]+$ && "$minor" =~ ^[0-9]+$ ]] || return 1
  [ "$major" -gt 20 ] || { [ "$major" -eq 20 ] && [ "$minor" -ge 9 ]; }
}
pick_node() {
  local cand
  for cand in "$NODE_BIN" "$NODE_DIR/bin/node" "$(command -v node 2>/dev/null || true)"; do
    if node_ok "$cand"; then
      NODE_BIN="$cand"
      return 0
    fi
  done
  return 1
}
if ! pick_node; then
  log "Downloading Node.js 22 into $NODE_DIR (no root needed)…"
  case "$(uname -m)" in
    x86_64 | amd64) arch=x64 ;;
    aarch64 | arm64) arch=arm64 ;;
    *) die "Unsupported processor type: $(uname -m)" ;;
  esac
  glibc="$(ldd --version 2>/dev/null | head -n1 | grep -oE '[0-9]+\.[0-9]+$' || true)"
  if [ -n "$glibc" ] && { [ "${glibc%.*}" -lt 2 ] || { [ "${glibc%.*}" -eq 2 ] && [ "${glibc#*.}" -lt 28 ]; }; }; then
    die "This server's operating system is too old for Node.js 22 (glibc $glibc, needs 2.28+). Ask the admin to update it."
  fi
  base="https://nodejs.org/dist/latest-v22.x"
  tmp="$(mktemp -d "$HOME/.filedrop-tmp.XXXXXX")"
  curl -fsSL "$base/SHASUMS256.txt" -o "$tmp/SHASUMS256.txt"
  file="$(grep -oE "node-v[0-9.]+-linux-$arch\.tar\.gz" "$tmp/SHASUMS256.txt" | head -n1)"
  [ -n "$file" ] || die "Could not find the Node.js download for linux-$arch."
  curl -fSL --progress-bar "$base/$file" -o "$tmp/$file"
  (cd "$tmp" && grep " $file\$" SHASUMS256.txt | sha256sum -c - >/dev/null) || die "The Node.js download is damaged. Run the script again."
  rm -rf "${NODE_DIR:?}"
  mkdir -p "$NODE_DIR"
  tar -xzf "$tmp/$file" -C "$NODE_DIR" --strip-components=1
  rm -rf "${tmp:?}"
  NODE_BIN="$NODE_DIR/bin/node"
  node_ok "$NODE_BIN" || die "Node.js could not be installed."
fi
PATH="$(dirname "$NODE_BIN"):$PATH"
export PATH
log "Node.js $("$NODE_BIN" -v) ($NODE_BIN)"

# ── 2. code → ~/filedrop (data folders are never touched) ───────────────────────────────────────────
log "Copying the app to $APP_DIR…"
mkdir -p "$APP_DIR"
if [ "$(cd "$SRC_DIR" && pwd -P)" != "$(cd "$APP_DIR" && pwd -P)" ]; then
  for d in src public prisma scripts deploy; do rm -rf "${APP_DIR:?}/$d"; done # drop old code files
  (cd "$SRC_DIR" && tar -cf - --exclude=./node_modules --exclude=./.next --exclude=./db --exclude=./uploads \
    --exclude=./.env --exclude=./.deploy.conf --exclude='./*.tar.gz' .) | (cd "$APP_DIR" && tar -xf -)
fi
mkdir -p "$APP_DIR/db" "$APP_DIR/uploads" "$APP_DIR/logs" "$APP_DIR/run"
chmod 700 "$APP_DIR/db"

# ── 3. settings (.env) — created once, never overwritten ────────────────────────────────────────────
ADMIN_PASSWORD=""
if [ "$FIRST_INSTALL" -eq 1 ]; then
  ADMIN_PASSWORD="$(head -c 48 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | cut -c1-16)"
  cat >"$APP_DIR/.env" <<EOF
# FileDrop server settings (created by deploy/hestia/install-user.sh)
DATABASE_URL=file:../db/custom.db
APP_URL=https://$DOMAIN
# The first admin account (used only while no admin exists). Change the password after logging in.
ADMIN_EMAIL=$EMAIL
ADMIN_PASSWORD=$ADMIN_PASSWORD
EOF
elif grep -q '^APP_URL=' "$APP_DIR/.env"; then
  sed -i "s#^APP_URL=.*#APP_URL=https://$DOMAIN#" "$APP_DIR/.env"
else
  echo "APP_URL=https://$DOMAIN" >>"$APP_DIR/.env"
fi
chmod 600 "$APP_DIR/.env"
printf 'DOMAIN=%q\nEMAIL=%q\nPORT=%q\nNODE_BIN=%q\n' "$DOMAIN" "$EMAIL" "$PORT" "$NODE_BIN" >"$CONF"
chmod 600 "$CONF"

# ── 4. dependencies, database schema, build ─────────────────────────────────────────────────────────
log "Installing dependencies and building (takes a few minutes)…"
cd "$APP_DIR"
npm ci --no-audit --no-fund
npx prisma generate
npx prisma db push --skip-generate # no --accept-data-loss: stops instead of deleting data
npm run build || die "The build failed. If the log above says 'Killed', the server ran out of memory — ask the admin for more RAM or build on a bigger server."

# ── 5. (re)start the app ────────────────────────────────────────────────────────────────────────────
KEEPALIVE="$APP_DIR/deploy/hestia/keepalive.sh"
bash "$KEEPALIVE" --stop
if "$NODE_BIN" -e "const s=require('net').createServer();s.once('error',()=>process.exit(0));s.listen($PORT,'127.0.0.1',()=>s.close(()=>process.exit(1)))"; then
  die "Port $PORT is already used by another program on this server. Run again with another port, e.g.:
    bash deploy/hestia/install-user.sh $DOMAIN $EMAIL 3211
  (then the admin must use that port in the Nginx template too)"
fi
bash "$KEEPALIVE"
for _ in $(seq 1 60); do
  "$NODE_BIN" -e "fetch('http://127.0.0.1:$PORT/api/settings').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" && break
  sleep 1
done
"$NODE_BIN" -e "fetch('http://127.0.0.1:$PORT/api/settings').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" ||
  die "The app did not start. See the log:  tail -n 50 $APP_DIR/logs/filedrop.log"

# ── done ────────────────────────────────────────────────────────────────────────────────────────────
log "FileDrop is running on 127.0.0.1:$PORT"
if [ -n "$ADMIN_PASSWORD" ]; then
  cat <<EOF

  Admin login (save it now, change the password after the first login):
     Email:     $EMAIL
     Password:  $ADMIN_PASSWORD
EOF
else
  printf '\n  First admin login: ADMIN_EMAIL / ADMIN_PASSWORD in %s/.env (until you change the password).\n' "$APP_DIR"
fi
cat <<EOF

  Still to do (see DEPLOY-HESTIA.md):
   1. Hestia panel → Cron Jobs → add, to run every minute (keeps the app running, also after a reboot):
        bash $KEEPALIVE
   2. The server admin installs the Nginx template once (for port $PORT), and you pick it for $DOMAIN.

  Log:       tail -f $APP_DIR/logs/filedrop.log
  Restart:   bash $KEEPALIVE --restart
  Data:      $APP_DIR/db (database + login secret), $APP_DIR/uploads (files)
EOF
