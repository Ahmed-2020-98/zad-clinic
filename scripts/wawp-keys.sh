#!/usr/bin/env bash
# Put the Wawp keys into the API's .env on the server (ADR 0009), without them going through
# chat, the shell history or the process list. Run it yourself from the repo root:
#
#   scripts/wawp-keys.sh
#
# It asks for the instance ID and the access token (hidden), keeps a backup of .env, sets
# WAWP_INSTANCE_ID and WAWP_ACCESS_TOKEN (and WAWP_PER_MINUTE=1 if it is not set yet), reloads the
# config and prints the session status (WORKING means the number is linked). MESSAGING_CHANNEL is
# left as it is, so patients get nothing until it is switched to wawp.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TARGET_FILE="${ZAD_TARGET_FILE:-$ROOT/scripts/targets/prod.env}"
[ -f "$TARGET_FILE" ] || { echo "No target file: $TARGET_FILE" >&2; exit 1; }
set -a
# shellcheck disable=SC1090
. "$TARGET_FILE"
set +a
SSH_HOST="$ZAD_SSH_HOST"
API_DIR="domains/${ZAD_API_DOMAIN}/laravel"
PHP=/opt/alt/php84/usr/bin/php

read -rp "Wawp instance ID: " id
read -rsp "Wawp access token (hidden): " token
echo
[ -n "$id" ] && [ -n "$token" ] || { echo "Both values are required." >&2; exit 1; }
case "$id$token" in *$'\n'* | *'='*) echo "The values must not contain a new line or '='." >&2; exit 1 ;; esac

# The values travel over ssh stdin into a private file that the next step reads and deletes.
printf 'WAWP_INSTANCE_ID=%s\nWAWP_ACCESS_TOKEN=%s\n' "$id" "$token" |
  ssh "$SSH_HOST" 'umask 077 && cat > ~/.wawp-keys.tmp'
unset token

ssh "$SSH_HOST" "API_DIR='$API_DIR' PHP='$PHP' bash -s" <<'REMOTE'
set -euo pipefail
trap 'rm -f ~/.wawp-keys.tmp' EXIT
cd ~/"$API_DIR"
cp -p .env ".env.bak-$(date +%Y%m%d-%H%M%S)"
"$PHP" <<'PHPCODE'
<?php
$env = file_get_contents('.env');
$set = [];
foreach (file(getenv('HOME').'/.wawp-keys.tmp', FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
    [$key, $value] = explode('=', $line, 2);
    $set[$key] = $value;
}
if (! preg_match('/^WAWP_PER_MINUTE=/m', $env)) {
    $set['WAWP_PER_MINUTE'] = '1';
}
foreach ($set as $key => $value) {
    if (preg_match('/[^A-Za-z0-9_.:\/-]/', $value)) {
        $value = '"'.addcslashes($value, '"\\$').'"';
    }
    $line = "{$key}={$value}";
    $pattern = '/^'.preg_quote($key, '/').'=.*$/m';
    $env = preg_match($pattern, $env)
        ? preg_replace_callback($pattern, fn () => $line, $env)
        : rtrim($env)."\n{$line}\n";
}
file_put_contents('.env', $env);
PHPCODE
"$PHP" artisan optimize >/dev/null
grep -E '^(MESSAGING_CHANNEL|WAWP_PER_MINUTE)=' .env
"$PHP" artisan tinker --execute='echo "Wawp session: ".(App\Messaging\Channels\WawpChannel::sessionStatus() ?? "UNREACHABLE").PHP_EOL;'
REMOTE
