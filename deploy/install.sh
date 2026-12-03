#!/usr/bin/env bash
# FileDrop — install or update on an Ubuntu / Debian server (run as root).
#
#   First install:  sudo bash deploy/install.sh files.example.com you@example.com
#   Update:         sudo bash deploy/install.sh            (re-uses the saved domain + email)
#
# Sets up: Node.js 22, the app in /opt/filedrop (user "filedrop"), a systemd service,
# Nginx as reverse proxy, a free Let's Encrypt HTTPS certificate and a daily database backup.
# Your data lives in /opt/filedrop/db (database + login secret) and /opt/filedrop/uploads (files).
set -Eeuo pipefail

APP_DIR=/opt/filedrop
APP_USER=filedrop
APP_HOME=/home/filedrop
PORT=3000
NODE_BIN=/usr/bin/node
BACKUP_DIR=/var/backups/filedrop
SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONF_DIR=/etc/filedrop # root-only: remembers domain + email for updates
CONF="$CONF_DIR/deploy.conf"

log() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
warn() { printf '\n\033[1;33mWARNING: %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }
trap 'printf "\n\033[1;31mERROR: the step above failed (install.sh line %s). Your data was not touched; fix the problem and run the script again.\033[0m\n" "$LINENO" >&2' ERR

[ "$(id -u)" -eq 0 ] || die "Run as root:  sudo bash deploy/install.sh <domain> <email>"
[ -f "$SRC_DIR/package.json" ] && [ -f "$SRC_DIR/scripts/start.mjs" ] || die "Run this from the unpacked FileDrop folder."
command -v apt-get >/dev/null || die "Only Ubuntu / Debian (apt) servers are supported by this script."
[ ! -d /usr/local/hestia ] || die "This server runs HestiaCP. This script would clash with Hestia's own Nginx.
Follow DEPLOY-HESTIA.md instead (bash deploy/hestia/install-user.sh)."

ARG_DOMAIN="${1:-}"
ARG_EMAIL="${2:-}"
DOMAIN=""
EMAIL=""
# shellcheck disable=SC1090
[ -f "$CONF" ] && . "$CONF"
DOMAIN="${ARG_DOMAIN:-$DOMAIN}"
EMAIL="${ARG_EMAIL:-$EMAIL}"
[[ "$DOMAIN" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,}$ ]] ||
  die "Give your domain and email, e.g.:  sudo bash deploy/install.sh files.example.com you@example.com"
[[ "$EMAIL" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || die "Give a valid email (used for the HTTPS certificate and the admin login)."

FIRST_INSTALL=0
[ -f "$APP_DIR/.env" ] || FIRST_INSTALL=1

# ── 1. system packages ──────────────────────────────────────────────────────────────────────────────
log "Installing system packages (nginx, certbot, sqlite3, rsync)…"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y curl ca-certificates openssl rsync sqlite3 nginx certbot python3-certbot-nginx

# ── 2. Node.js ≥ 20.9 (Next.js 16 needs it) ─────────────────────────────────────────────────────────
node_ok() {
  [ -x "$NODE_BIN" ] || return 1
  local v major minor
  v="$("$NODE_BIN" -v | tr -d v)"
  major="${v%%.*}"
  minor="$(echo "$v" | cut -d. -f2)"
  [ "$major" -gt 20 ] || { [ "$major" -eq 20 ] && [ "$minor" -ge 9 ]; }
}
if ! node_ok; then
  log "Installing Node.js 22 LTS (NodeSource)…"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
node_ok || die "Node.js 20.9+ is required at $NODE_BIN."
log "Node.js $("$NODE_BIN" -v)"

# ── 3. swap on small servers (the build needs ~1.5 GB of memory) ─────────────────────────────────────
mem_mb=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
swap_mb=$(awk '/SwapTotal/ {print int($2/1024)}' /proc/meminfo)
if [ "$mem_mb" -lt 2000 ] && [ "$swap_mb" -lt 1000 ] && [ ! -f /swapfile ]; then
  log "Only ${mem_mb} MB RAM — adding a 2 GB swap file so the build does not run out of memory…"
  if { fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048; } &&
    chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile; then
    grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
  else
    rm -f /swapfile
    warn "Could not add swap (some VPS types do not allow it). If the build gets killed, use a server with 2 GB RAM."
  fi
fi

# ── 4. app user + code ──────────────────────────────────────────────────────────────────────────────
id -u "$APP_USER" >/dev/null 2>&1 ||
  useradd --system --create-home --home-dir "$APP_HOME" --shell /usr/sbin/nologin "$APP_USER"

log "Copying the app to $APP_DIR…"
mkdir -p "$APP_DIR"
if [ "$(realpath "$SRC_DIR")" != "$(realpath "$APP_DIR")" ]; then
  # --delete removes old code files; the excluded data folders are never touched
  rsync -a --delete \
    --exclude '/node_modules' --exclude '/.next' --exclude '/db' --exclude '/uploads' \
    --exclude '/.env' --exclude '/*.tar.gz' \
    "$SRC_DIR"/ "$APP_DIR"/
fi
mkdir -p "$APP_DIR/db" "$APP_DIR/uploads"

# ── 5. settings (.env) — created once, never overwritten ────────────────────────────────────────────
ADMIN_PASSWORD=""
if [ "$FIRST_INSTALL" -eq 1 ]; then
  ADMIN_PASSWORD="$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9' | cut -c1-16)"
  cat >"$APP_DIR/.env" <<EOF
# FileDrop server settings (created by deploy/install.sh)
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
install -d -m 700 -o root -g root "$CONF_DIR"
printf 'DOMAIN=%q\nEMAIL=%q\n' "$DOMAIN" "$EMAIL" >"$CONF"
chmod 600 "$CONF"

chown -R "$APP_USER:$APP_USER" "$APP_DIR"
chmod 600 "$APP_DIR/.env"
chmod 700 "$APP_DIR/db"

# ── 6. install dependencies, database schema, build ─────────────────────────────────────────────────
log "Installing dependencies and building (takes a few minutes)…"
runuser -u "$APP_USER" -- env HOME="$APP_HOME" PATH="$(dirname "$NODE_BIN"):/usr/bin:/bin" bash -c "
  set -euo pipefail
  cd '$APP_DIR'
  npm ci --no-audit --no-fund
  npx prisma generate
  # no --accept-data-loss: if a schema change would delete data, this stops instead
  npx prisma db push --skip-generate
  npm run build
"

# ── 7. systemd service ──────────────────────────────────────────────────────────────────────────────
log "Setting up the filedrop service…"
cat >/etc/systemd/system/filedrop.service <<EOF
[Unit]
Description=FileDrop file sharing
After=network.target

[Service]
Type=simple
User=$APP_USER
Group=$APP_USER
WorkingDirectory=$APP_DIR
Environment=NODE_ENV=production
Environment=PORT=$PORT
Environment=HOSTNAME=127.0.0.1
ExecStart=$NODE_BIN scripts/start.mjs
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable filedrop >/dev/null
systemctl restart filedrop

for _ in $(seq 1 60); do
  curl -fsS -o /dev/null "http://127.0.0.1:$PORT/api/settings" && break
  sleep 1
done
curl -fsS -o /dev/null "http://127.0.0.1:$PORT/api/settings" ||
  die "The app did not start. See the log:  journalctl -u filedrop -n 50 --no-pager"
log "App is running on 127.0.0.1:$PORT"

# ── 8. Nginx reverse proxy ──────────────────────────────────────────────────────────────────────────
log "Configuring Nginx for $DOMAIN…"
cat >/etc/nginx/sites-available/filedrop <<EOF
# FileDrop — written by deploy/install.sh (re-running the script rewrites it; certbot re-adds HTTPS)
limit_req_zone \$binary_remote_addr zone=filedrop_auth:10m rate=10r/m;

server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;

    # big files arrive in 8 MB chunks; small files in batches of up to 100 MB
    client_max_body_size 110m;

    add_header X-Content-Type-Options nosniff always;
    add_header X-Frame-Options SAMEORIGIN always;
    add_header Referrer-Policy strict-origin-when-cross-origin always;

    proxy_http_version 1.1;
    proxy_set_header Host \$host;
    proxy_set_header X-Real-IP \$remote_addr;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_set_header X-Forwarded-Host \$host;
    # stream uploads/downloads straight through (no temp files, no buffering of GB downloads)
    proxy_request_buffering off;
    proxy_buffering off;
    proxy_read_timeout 3600s;
    proxy_send_timeout 3600s;

    # slow down password guessing
    location ~ ^/api/auth/(login|register|password)\$ {
        limit_req zone=filedrop_auth burst=10 nodelay;
        limit_req_status 429;
        proxy_pass http://127.0.0.1:$PORT;
    }

    location / {
        proxy_pass http://127.0.0.1:$PORT;
    }
}
EOF
ln -sf /etc/nginx/sites-available/filedrop /etc/nginx/sites-enabled/filedrop
nginx -t
systemctl enable nginx >/dev/null
systemctl reload nginx || systemctl restart nginx

# ── 9. firewall (only if ufw is already on) ─────────────────────────────────────────────────────────
if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
  ufw allow OpenSSH >/dev/null
  ufw allow 'Nginx Full' >/dev/null
fi

# ── 10. HTTPS (Let's Encrypt) ───────────────────────────────────────────────────────────────────────
HTTPS_OK=0
log "Getting the HTTPS certificate for $DOMAIN…"
if certbot --nginx -d "$DOMAIN" --redirect --non-interactive --agree-tos -m "$EMAIL" --keep-until-expiring; then
  HTTPS_OK=1
else
  warn "Could not get the HTTPS certificate. Check that the domain's DNS 'A' record points to this
server's IP and that ports 80 and 443 are open (also in your provider's cloud firewall). Then run:
    sudo certbot --nginx -d $DOMAIN --redirect -m $EMAIL --agree-tos"
fi

# ── 11. daily database backup (keeps 14 days) ───────────────────────────────────────────────────────
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
cat >/etc/cron.d/filedrop-backup <<EOF
# FileDrop: daily database backup at 03:30 (uploaded files are not included — back up $APP_DIR/uploads separately)
30 3 * * * root sqlite3 $APP_DIR/db/custom.db ".backup '$BACKUP_DIR/custom-\$(date +\%F).db'" && cp $APP_DIR/db/.jwt-secret $BACKUP_DIR/ 2>/dev/null; find $BACKUP_DIR -name 'custom-*.db' -mtime +14 -delete
EOF

# ── done ────────────────────────────────────────────────────────────────────────────────────────────
URL="http://$DOMAIN"
[ "$HTTPS_OK" -eq 1 ] && URL="https://$DOMAIN"
log "FileDrop is live: $URL"
if [ -n "$ADMIN_PASSWORD" ]; then
  cat <<EOF

  Admin login (save it now, then change the password after logging in):
     Email:     $EMAIL
     Password:  $ADMIN_PASSWORD

EOF
else
  printf '\n  First admin login: ADMIN_EMAIL / ADMIN_PASSWORD in %s/.env (until you change the password).\n\n' "$APP_DIR"
fi
cat <<EOF
  Logs:      journalctl -u filedrop -f
  Restart:   sudo systemctl restart filedrop
  Data:      $APP_DIR/db (database + login secret), $APP_DIR/uploads (files)
  Backups:   $BACKUP_DIR (database, daily)
  Update:    unpack the new package and run  sudo bash deploy/install.sh
EOF
