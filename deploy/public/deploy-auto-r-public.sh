#!/usr/bin/env bash
set -euo pipefail
umask 077

DOMAIN="${AUTO_R_PUBLIC_DOMAIN:?Set AUTO_R_PUBLIC_DOMAIN to the public hostname}"
EXPECTED_IPV4="${AUTO_R_PUBLIC_IPV4:?Set AUTO_R_PUBLIC_IPV4 to the public IPv4 address}"
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_FILE="$PROJECT_ROOT/.env"
DEPLOY_ROOT="$PROJECT_ROOT/deploy/public"
ACME_WEBROOT="/www/wwwroot/$DOMAIN"
TLS_DIR="$PROJECT_ROOT/runtime/tls/$DOMAIN"
NGINX_BIN="/www/server/nginx/sbin/nginx"
NGINX_MAIN_CONF="/www/server/nginx/conf/nginx.conf"
NGINX_VHOST="/www/server/panel/vhost/nginx/$DOMAIN.conf"
SUDOERS_FILE="/etc/sudoers.d/auto-r-nginx-reload"
NODE_BIN="${NODE_BIN:-/opt/auto-r/node/v22.18.0/bin/node}"

fail() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

[[ ${#DOMAIN} -le 253 && "$DOMAIN" =~ ^([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$ ]] || fail "Invalid AUTO_R_PUBLIC_DOMAIN"
[[ "$EXPECTED_IPV4" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] || fail "Invalid AUTO_R_PUBLIC_IPV4"
for octet in ${EXPECTED_IPV4//./ }; do
  ((10#$octet <= 255)) || fail "Invalid AUTO_R_PUBLIC_IPV4"
done
ACME_HOME="${AUTO_R_ACME_HOME:-$HOME/.acme.sh}"
[[ "$(id -u)" -ne 0 ]] || fail "Run this as the ChemMind service user, not root. The script requests sudo only for Nginx-owned files."
[[ -f "$ENV_FILE" ]] || fail "$ENV_FILE does not exist"
[[ -x "$NODE_BIN" ]] || NODE_BIN="$(command -v node || true)"
[[ -x "$NODE_BIN" ]] || fail "Node.js is not available"
[[ -x "$NGINX_BIN" ]] || fail "BaoTa Nginx was not found at $NGINX_BIN"
command -v git >/dev/null || fail "git is required to install the official acme.sh client"
command -v curl >/dev/null || fail "curl is required for deployment checks"

resolved="$(getent ahostsv4 "$DOMAIN" | awk '{print $1}' | sort -u)" || fail "Cannot resolve AUTO_R_PUBLIC_DOMAIN"
[[ "$resolved" == "$EXPECTED_IPV4" ]] || fail "DNS does not match AUTO_R_PUBLIC_IPV4"

has_managed_db_admin() {
  (
    cd "$PROJECT_ROOT" && "$NODE_BIN" --input-type=module -e '
      import fs from "node:fs";
      import { parseEnv } from "node:util";
      try {
        for (const [k, v] of Object.entries(parseEnv(fs.readFileSync(".env", "utf8")))) {
          if (!(k in process.env)) process.env[k] = v;
        }
      } catch {}
      const { query, closeDatabase } = await import("./apps/api/src/repositories/database.mjs");
      try {
        const res = await query(
          "SELECT 1 FROM public.user_accounts WHERE role = \x27admin\x27 AND status = \x27active\x27 AND NOT legacy_credential AND NOT must_change_password LIMIT 1"
        );
        await closeDatabase();
        process.exit(res.rowCount > 0 ? 0 : 1);
      } catch {
        await closeDatabase().catch(() => {});
        process.exit(1);
      }
    '
  ) >/dev/null 2>&1
}

if ! has_managed_db_admin; then
  grep -Eq '^AUTO_R_LOGIN_USERNAME=[A-Za-z0-9][A-Za-z0-9_.-]{2,47}$' "$ENV_FILE" || fail "Set AUTO_R_LOGIN_USERNAME in .env first (or create an active admin in public.user_accounts)"

  if ! grep -Eq '^AUTO_R_LOGIN_PASSWORD_HASH=[a-f0-9]{64}$' "$ENV_FILE"; then
    printf 'Set a new public-testing password. Input is hidden and plaintext is never written.\n'
    while true; do
      IFS= read -r -s -p "New Auto R password: " first_password
      printf '\n'
      IFS= read -r -s -p "Repeat password: " second_password
      printf '\n'
      [[ "$first_password" == "$second_password" ]] || { printf 'Passwords do not match.\n' >&2; continue; }
      if password_hash="$(printf '%s' "$first_password" | "$NODE_BIN" "$DEPLOY_ROOT/hash-login-password.mjs" 2>/dev/null)"; then
        break
      fi
      printf 'Use at least 16 characters with upper/lower case, a number and a symbol.\n' >&2
    done
    unset first_password second_password
    cp -p "$ENV_FILE" "$ENV_FILE.before-public-deployment"
    env_temp="$(mktemp "$PROJECT_ROOT/.env.public.XXXXXX")"
    awk -v password_hash="$password_hash" '
      BEGIN { replaced = 0 }
      /^AUTO_R_LOGIN_PASSWORD_HASH=/ {
        if (!replaced) print "AUTO_R_LOGIN_PASSWORD_HASH=" password_hash
        replaced = 1
        next
      }
      { print }
      END { if (!replaced) print "AUTO_R_LOGIN_PASSWORD_HASH=" password_hash }
    ' "$ENV_FILE" > "$env_temp"
    chmod 600 "$env_temp"
    mv "$env_temp" "$ENV_FILE"
    unset password_hash
    systemctl --user restart auto-r.service
    systemctl --user is-active --quiet auto-r.service || fail "Auto R did not restart after credential rotation"
  fi
fi

PUBLIC_ORIGIN="https://$DOMAIN"
env_public_temp="$(mktemp "$PROJECT_ROOT/.env.origin.XXXXXX")"
awk -v origin="$PUBLIC_ORIGIN" '
  function is_local_or_empty(val) {
    return val == "" || val ~ /^https?:\/\/(localhost|127\.0\.0\.1)(:[0-9]+)?(\/|$)/
  }
  /^CHEMMIND_PUBLIC_URL=/ {
    saw_chemmind = 1
    val = substr($0, index($0, "=") + 1)
    if (is_local_or_empty(val)) { print "CHEMMIND_PUBLIC_URL=" origin; next }
  }
  /^AUTO_R_MCP_PUBLIC_URL=/ {
    saw_mcp_url = 1
    val = substr($0, index($0, "=") + 1)
    if (is_local_or_empty(val)) { print "AUTO_R_MCP_PUBLIC_URL=" origin; next }
  }
  /^AUTO_R_MCP_BROWSER_ORIGINS=/ {
    saw_mcp_origins = 1
    val = substr($0, index($0, "=") + 1)
    if (is_local_or_empty(val)) { print "AUTO_R_MCP_BROWSER_ORIGINS=" origin; next }
  }
  { print }
  END {
    if (!saw_chemmind) print "CHEMMIND_PUBLIC_URL=" origin
    if (!saw_mcp_url) print "AUTO_R_MCP_PUBLIC_URL=" origin
    if (!saw_mcp_origins) print "AUTO_R_MCP_BROWSER_ORIGINS=" origin
  }
' "$ENV_FILE" > "$env_public_temp"
chmod 600 "$env_public_temp"
if ! cmp -s "$ENV_FILE" "$env_public_temp"; then
  mv "$env_public_temp" "$ENV_FILE"
  if systemctl --user is-active --quiet auto-r.service 2>/dev/null; then
    systemctl --user restart auto-r.service
    systemctl --user is-active --quiet auto-r.service || fail "Auto R did not restart after public URL sync"
  fi
else
  rm -f "$env_public_temp"
fi

mkdir -p "$TLS_DIR"
chmod 700 "$TLS_DIR"

render_config() {
  local source="$1"
  local target="$2"
  sed \
    -e "s|__AUTO_R_DOMAIN__|$DOMAIN|g" \
    -e "s|__AUTO_R_ACME_WEBROOT__|$ACME_WEBROOT|g" \
    -e "s|__AUTO_R_TLS_DIR__|$TLS_DIR|g" \
    "$source" > "$target"
}

bootstrap_config="$(mktemp)"
final_config="$(mktemp)"
sudoers_config="$(mktemp)"
acme_source=""
challenge_probe=""
cleanup() {
  [[ -z "$challenge_probe" ]] || rm -f "$challenge_probe"
  rm -f "$bootstrap_config" "$final_config" "$sudoers_config"
  [[ -z "$acme_source" ]] || rm -rf "$acme_source"
}
trap cleanup EXIT

render_config "$DEPLOY_ROOT/auto-r-bootstrap.nginx.conf.template" "$bootstrap_config"
render_config "$DEPLOY_ROOT/auto-r.nginx.conf.template" "$final_config"

printf '%s ALL=(root) NOPASSWD: %s -t -c %s, %s -s reload -c %s\n' \
  "$(id -un)" "$NGINX_BIN" "$NGINX_MAIN_CONF" "$NGINX_BIN" "$NGINX_MAIN_CONF" > "$sudoers_config"

printf 'Installing the isolated HTTP bootstrap site. sudo will prompt in this terminal.\n'
sudo install -m 0440 "$sudoers_config" "$SUDOERS_FILE"
sudo visudo -cf "$SUDOERS_FILE" >/dev/null
sudo install -d -m 0755 -o "$(id -un)" -g "$(id -gn)" \
  "$ACME_WEBROOT" "$ACME_WEBROOT/.well-known" "$ACME_WEBROOT/.well-known/acme-challenge"
sudo install -m 0644 "$bootstrap_config" "$NGINX_VHOST"
sudo "$NGINX_BIN" -t -c "$NGINX_MAIN_CONF"
sudo "$NGINX_BIN" -s reload -c "$NGINX_MAIN_CONF"

challenge_probe="$ACME_WEBROOT/.well-known/acme-challenge/auto-r-probe"
printf 'auto-r-public-probe\n' > "$challenge_probe"
chmod 644 "$challenge_probe"
curl -fsS --max-time 20 "http://$DOMAIN/.well-known/acme-challenge/auto-r-probe" | grep -qx 'auto-r-public-probe' \
  || fail "The HTTP-01 webroot is not publicly reachable"
rm -f "$challenge_probe"
challenge_probe=""

if [[ ! -x "$ACME_HOME/acme.sh" ]]; then
  acme_source="$(mktemp -d)"
  git clone --depth 1 https://github.com/acmesh-official/acme.sh.git "$acme_source/acme.sh"
  (
    cd "$acme_source/acme.sh"
    ./acme.sh --install --home "$ACME_HOME" --config-home "$ACME_HOME"
  )
fi

(
  umask 022
  "$ACME_HOME/acme.sh" --issue --server letsencrypt --home "$ACME_HOME" --config-home "$ACME_HOME" \
    --keylength ec-256 -d "$DOMAIN" -w "$ACME_WEBROOT"
)

reload_command="sudo -n $NGINX_BIN -t -c $NGINX_MAIN_CONF && sudo -n $NGINX_BIN -s reload -c $NGINX_MAIN_CONF"
"$ACME_HOME/acme.sh" --install-cert --home "$ACME_HOME" --config-home "$ACME_HOME" \
  --ecc -d "$DOMAIN" --key-file "$TLS_DIR/key.pem" --fullchain-file "$TLS_DIR/fullchain.pem" \
  --reloadcmd "$reload_command"
chmod 600 "$TLS_DIR/key.pem"
chmod 644 "$TLS_DIR/fullchain.pem"

sudo install -m 0644 "$final_config" "$NGINX_VHOST"
sudo "$NGINX_BIN" -t -c "$NGINX_MAIN_CONF"
sudo "$NGINX_BIN" -s reload -c "$NGINX_MAIN_CONF"

curl -fsSI --max-time 20 "https://$DOMAIN/" >/dev/null
printf 'Auto R public deployment is ready: https://%s\n' "$DOMAIN"
