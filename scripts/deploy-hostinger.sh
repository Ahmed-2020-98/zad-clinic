#!/usr/bin/env bash
# Deploy the Zad demo to Hostinger Cloud.
#
#   scripts/deploy-hostinger.sh [api|site|dashboard|all|setup]   (default: all)
#
#   api        Laravel → https://API_DOMAIN  (committed code: git archive HEAD:backend)
#   site       apps/site → https://SITE_DOMAIN
#   dashboard  apps/dashboard → https://APP_DOMAIN
#   setup      once per new account: Laravel folder, production .env, migrate + seed, cron jobs
#
# Account and domains come from ZAD_TARGET_FILE if set, else scripts/targets/prod.env when it exists
# on this machine (the center's account), else scripts/targets/demo.env (the retired trial environment).
#
# Needs: ssh access to the hosting account (ZAD_SSH_HOST, an ~/.ssh/config alias), a Hostinger
# API token (HOSTINGER_API_TOKEN or ZAD_TOKEN_FILE; only the trial account may fall back to the
# hostinger-hosting MCP entry in ~/.claude.json), and node/npm locally.
#
# Why the Next apps are built here: Hostinger's Node build sandbox cannot start Turbopack's CSS
# worker (Tailwind), and it serves Next.js only from `output: "standalone"`. So each app is copied
# out of the monorepo with its workspace packages vendored in, built locally as standalone, and
# uploaded with a no-op build script; Hostinger then only installs, publishes and restarts it.
set -euo pipefail

TARGET="${1:-all}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [ -n "${ZAD_TARGET_FILE:-}" ]; then TARGET_FILE="$ZAD_TARGET_FILE"
elif [ -f "$ROOT/scripts/targets/prod.env" ]; then TARGET_FILE="$ROOT/scripts/targets/prod.env"
else TARGET_FILE="$ROOT/scripts/targets/demo.env"; fi
[ -f "$TARGET_FILE" ] || { echo "No target file: $TARGET_FILE" >&2; exit 1; }
set -a
# shellcheck disable=SC1090
. "$TARGET_FILE"
set +a
SSH_HOST="$ZAD_SSH_HOST"
HUSER="$ZAD_HOSTINGER_USER"
SITE_DOMAIN="$ZAD_SITE_DOMAIN"
APP_DOMAIN="$ZAD_APP_DOMAIN"
API_DOMAIN="$ZAD_API_DOMAIN"
API_URL="https://${API_DOMAIN}"
PHP=/opt/alt/php84/usr/bin/php
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

say() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
die() { printf '\033[31m%s\033[0m\n' "$*" >&2; exit 1; }
path() { case "$1" in "~/"*) printf '%s' "$HOME/${1#\~/}" ;; *) printf '%s' "$1" ;; esac; }

token() {
  if [ -n "${HOSTINGER_API_TOKEN:-}" ]; then printf '%s' "$HOSTINGER_API_TOKEN"; return; fi
  if [ -n "${ZAD_TOKEN_FILE:-}" ]; then tr -d '[:space:]' <"$(path "$ZAD_TOKEN_FILE")"; return; fi
  # The saved MCP token belongs to the trial account: never use it for another one.
  [ "$HUSER" = u300114289 ] || die "No API token for ${HUSER}: set ZAD_TOKEN_FILE in ${TARGET_FILE}."
  python3 - <<'PY'
import json, os
d = json.load(open(os.path.expanduser("~/.claude.json")))
s = d.get("mcpServers", {}).get("hostinger-hosting") or next(
    v["mcpServers"]["hostinger-hosting"] for v in d.get("projects", {}).values() if "hostinger-hosting" in v.get("mcpServers", {}))
print(s["env"]["HOSTINGER_API_TOKEN"], end="")
PY
}

hapi() { # hapi METHOD PATH [JSON]
  local auth; auth="Authorization: Bearer $(token)"
  if [ $# -ge 3 ]; then
    curl -sS -X "$1" -H "$auth" -H "Content-Type: application/json" -d "$3" "https://developers.hostinger.com$2"
  else
    curl -sS -X "$1" -H "$auth" "https://developers.hostinger.com$2"
  fi
}

json() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)"; }

deploy_api() {
  say "API → ${API_DOMAIN} (commit $(git -C "$ROOT" rev-parse --short HEAD))"
  git -C "$ROOT" diff --quiet HEAD -- backend || echo "note: uncommitted backend changes are NOT deployed (only HEAD is)."
  git -C "$ROOT" archive --format=tar.gz -o "$WORK/backend.tar.gz" HEAD:backend
  scp -q "$WORK/backend.tar.gz" "${SSH_HOST}:domains/${API_DOMAIN}/backend.tar.gz"
  # .env and storage/ on the server are kept: the archive has no .env and only empty storage dirs.
  ssh "$SSH_HOST" bash -se <<EOF
set -e
cd ~/domains/${API_DOMAIN}
tar -xzf backend.tar.gz -C laravel && rm backend.tar.gz && rm -rf laravel/tests
cd laravel
${PHP} artisan down --retry=15 >/dev/null || true
${PHP} -d memory_limit=1G /usr/local/bin/composer install --no-dev --optimize-autoloader --no-interaction --no-progress -q
${PHP} artisan migrate --force
${PHP} artisan optimize >/dev/null
${PHP} artisan queue:restart >/dev/null
${PHP} artisan up
EOF
  local code; code=$(curl -sS -o /dev/null -w '%{http_code}' "${API_URL}/api/public/branches")
  [ "$code" = 200 ] || die "API check failed: ${API_URL}/api/public/branches → ${code}"
  echo "API OK (${API_URL}/api/public/branches → 200)"
}

build_app() { # build_app APP → $WORK/APP.zip
  local app=$1 out="$WORK/$app"
  git -C "$ROOT" diff --quiet HEAD -- "apps/$app" packages || echo "note: deploying uncommitted changes in apps/$app or packages/."
  mkdir -p "$out/vendor"
  rsync -a --exclude node_modules --exclude .next --exclude 'tsconfig.tsbuildinfo' --exclude 'AGENTS.md' --exclude '.env*' "$ROOT/apps/$app/" "$out/"
  rsync -a --exclude node_modules "$ROOT/packages/ui/" "$out/vendor/ui/"
  if grep -q '"@zad/api-client"' "$ROOT/apps/$app/package.json"; then
    rsync -a --exclude node_modules "$ROOT/packages/api-client/" "$out/vendor/api-client/"
  fi
  local redirect=""
  [ "$app" = site ] && redirect="${ZAD_REDIRECT_SITE:-}"
  [ "$app" = dashboard ] && redirect="${ZAD_REDIRECT_APP:-}"
  REDIRECT_TO="$redirect" python3 - "$out" <<'PY'
import json, os, sys
out = sys.argv[1]
p = os.path.join(out, "package.json"); d = json.load(open(p))
deps = d["dependencies"]
for name, folder in (("@zad/ui", "ui"), ("@zad/api-client", "api-client")):
    if name in deps:
        deps[name] = f"file:./vendor/{folder}"
if "@zad/api-client" in deps:
    deps["openapi-fetch"] = "^0.14.0"
d.pop("packageManager", None)
d["engines"] = {"node": ">=22"}
json.dump(d, open(p, "w"), indent=2)
client = os.path.join(out, "vendor/api-client/package.json")
if os.path.exists(client):
    c = json.load(open(client)); c.pop("devDependencies", None); c.pop("scripts", None); json.dump(c, open(client, "w"), indent=2)
cfg = os.path.join(out, "next.config.ts"); s = open(cfg).read()
if 'output: "standalone"' not in s:
    s = s.replace("const nextConfig: NextConfig = {", 'const nextConfig: NextConfig = {\n  output: "standalone",', 1)
    open(cfg, "w").write(s)
# A retired environment redirects every path to the live one (ZAD_REDIRECT_SITE / ZAD_REDIRECT_APP in the target file).
redirect = os.environ.get("REDIRECT_TO")
if redirect:
    s = open(cfg).read()
    rule = '  async redirects() {\n    return [{ source: "/:path*", destination: "%s/:path*", permanent: true }];\n  },\n' % redirect.rstrip("/")
    s = s.replace("const nextConfig: NextConfig = {", "const nextConfig: NextConfig = {\n" + rule, 1)
    open(cfg, "w").write(s)
PY
  say "Building $app locally"
  (cd "$out" && npm install --no-audit --no-fund --loglevel=error >/dev/null \
    && API_URL="$API_URL" NEXT_PUBLIC_SITE_URL="https://${SITE_DOMAIN}" NEXT_TELEMETRY_DISABLED=1 npm run build >"$WORK/$app-build.log" 2>&1) \
    || { tail -30 "$WORK/$app-build.log"; die "$app build failed"; }
  (
    cd "$out"
    mkdir -p .next/standalone/.next
    rsync -a .next/static .next/standalone/.next/
    [ -d public ] && rsync -a public .next/standalone/
    # sharp serves next/image only (unused here) and the traced binaries are for this machine's OS.
    rm -rf .next/standalone/node_modules/@img .next/standalone/node_modules/sharp .next/cache node_modules
    python3 - <<'PY'
import json
d = json.load(open("package.json"))
d["scripts"]["build"] = "node -e \"require('fs').accessSync('.next/standalone/server.js')\""
json.dump(d, open("package.json", "w"), indent=2)
PY
    zip -qr "$WORK/$app.zip" . -x '*.DS_Store'
  )
}

deploy_app() { # deploy_app APP DOMAIN
  local app=$1 domain=$2
  build_app "$app"
  say "Uploading $app → ${domain} ($(du -h "$WORK/$app.zip" | cut -f1))"
  scp -q "$WORK/$app.zip" "${SSH_HOST}:domains/${domain}/public_html/$app.zip"
  local base="/api/hosting/v1/accounts/${HUSER}/websites/${domain}/nodejs/builds"
  hapi PUT "$base/settings/env" "{\"env_vars\":[{\"key\":\"API_URL\",\"value\":\"${API_URL}\"},{\"key\":\"NEXT_TELEMETRY_DISABLED\",\"value\":\"1\"}]}" >/dev/null
  local uuid
  uuid=$(hapi POST "$base" "{\"node_version\":22,\"app_type\":\"next\",\"output_directory\":\".next\",\"build_script\":\"build\",\"package_manager\":\"npm\",\"source_type\":\"archive\",\"source_options\":{\"archive_path\":\"$app.zip\"}}" | json "d['uuid']")
  echo "Hostinger build $uuid"
  local state=pending
  for _ in $(seq 1 45); do
    sleep 20
    state=$(hapi GET "$base/$uuid" | json "d.get('state')" 2>/dev/null || echo unknown)
    case "$state" in completed|failed) break ;; esac
  done
  if [ "$state" != completed ]; then
    hapi GET "$base/$uuid/logs" | json "d.get('logs','')[-2500:]" || true
    die "$app deploy ended as: $state"
  fi
  local code; code=$(curl -sS -o /dev/null -w '%{http_code}' "https://${domain}/")
  case "$code" in 200|307) echo "$app OK (https://${domain}/ → $code)" ;; *) die "$app check failed: https://${domain}/ → $code" ;; esac
}

setup_account() { # once per new account; safe to re-run (keeps an existing .env and cron jobs)
  say "Setting up ${API_DOMAIN} on ${HUSER} (ssh ${SSH_HOST})"
  [ -n "${ZAD_DB_NAME:-}" ] && [ -n "${ZAD_DB_USER:-}" ] && [ -n "${ZAD_DB_PASSWORD_FILE:-}" ] \
    || die "Set ZAD_DB_NAME, ZAD_DB_USER and ZAD_DB_PASSWORD_FILE in ${TARGET_FILE}."
  local pass; pass="$(path "$ZAD_DB_PASSWORD_FILE")"
  [ -s "$pass" ] || die "Missing or empty ${pass}."
  scp -q "$ROOT/scripts/hostinger-setup-remote.sh" "${SSH_HOST}:zad-setup.sh"
  # The password goes over ssh stdin only.
  ssh "$SSH_HOST" "bash ~/zad-setup.sh ${API_DOMAIN} ${APP_DOMAIN} ${SITE_DOMAIN} ${ZAD_DB_NAME} ${ZAD_DB_USER}; rm -f ~/zad-setup.sh" <"$pass"

  # First code upload (migrations run inside), then the production seed: roles, branches and the
  # catalogue only, no demo users or patients. Seeders use firstOrCreate, so re-running is safe.
  deploy_api
  ssh "$SSH_HOST" "cd ~/domains/${API_DOMAIN}/laravel && ${PHP} artisan db:seed --force && ${PHP} artisan optimize >/dev/null"

  say "Cron jobs"
  local artisan="/home/${HUSER}/domains/${API_DOMAIN}/laravel/artisan" existing cmd
  existing=$(hapi GET "/api/hosting/v1/accounts/${HUSER}/cron-jobs" || true)
  for cmd in "schedule:run" "queue:work --stop-when-empty --max-time=55"; do
    if printf '%s' "$existing" | grep -qF "${artisan} ${cmd}"; then echo "exists: ${cmd}"; continue; fi
    hapi POST "/api/hosting/v1/accounts/${HUSER}/cron-jobs" \
      "{\"time\":\"* * * * *\",\"command\":\"${PHP} ${artisan} ${cmd}\"}" >/dev/null
    echo "added: ${cmd}"
  done
  echo
  echo "Next, the owner account (run it yourself, the password stays on the server):"
  echo "  ssh ${SSH_HOST} ${PHP} domains/${API_DOMAIN}/laravel/artisan users:create-owner"
}

case "$TARGET" in
  api) deploy_api ;;
  site) deploy_app site "$SITE_DOMAIN" ;;
  dashboard) deploy_app dashboard "$APP_DOMAIN" ;;
  all) deploy_api; deploy_app site "$SITE_DOMAIN"; deploy_app dashboard "$APP_DOMAIN" ;;
  setup) setup_account ;;
  *) die "usage: $0 [api|site|dashboard|all|setup]" ;;
esac
say "Done"
