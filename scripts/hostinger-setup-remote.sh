#!/usr/bin/env bash
# Runs ON the Hostinger server, once per new account (called by `deploy-hostinger.sh setup`).
# Prepares ~/domains/API_DOMAIN for Laravel and writes a production .env. The database password
# arrives on stdin, so it never appears in a command line, a log or this repository.
#
#   bash hostinger-setup-remote.sh API_DOMAIN APP_DOMAIN SITE_DOMAIN DB_NAME DB_USER < password
set -euo pipefail
API_DOMAIN=$1 APP_DOMAIN=$2 SITE_DOMAIN=$3 DB_NAME=$4 DB_USER=$5
IFS= read -r DB_PASSWORD || true # the password file has no trailing newline
[ -n "$DB_PASSWORD" ] || { echo "No database password on stdin" >&2; exit 1; }

cd ~/domains/"$API_DOMAIN"
mkdir -p laravel
if [ -e public_html ] && [ ! -L public_html ]; then mv public_html "public_html.default-$(date +%s)"; fi
ln -sfn laravel/public public_html

if [ -f laravel/.env ]; then
  echo "laravel/.env already exists: kept as is"
  exit 0
fi

umask 077
cat >laravel/.env <<ENV
APP_NAME="Zad Dental"
APP_ENV=production
APP_KEY=base64:$(openssl rand -base64 32)
APP_DEBUG=false
APP_URL=https://${API_DOMAIN}
APP_TIMEZONE=Africa/Cairo
APP_LOCALE=ar
APP_FALLBACK_LOCALE=en
LOG_CHANNEL=daily
LOG_LEVEL=warning
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=${DB_NAME}
DB_USERNAME=${DB_USER}
DB_PASSWORD="${DB_PASSWORD}"
SESSION_DRIVER=database
SESSION_LIFETIME=120
SESSION_ENCRYPT=false
SESSION_PATH=/
SESSION_DOMAIN=null
SESSION_SECURE_COOKIE=true
BROADCAST_CONNECTION=log
FILESYSTEM_DISK=local
QUEUE_CONNECTION=database
CACHE_STORE=database
MAIL_MAILER=log
SANCTUM_STATEFUL_DOMAINS=${APP_DOMAIN}
FRONTEND_URL=https://${APP_DOMAIN}
SITE_URL=https://${SITE_DOMAIN}
MEDICAL_DISK_DRIVER=local
MESSAGING_CHANNEL=log
TWO_FACTOR_ENABLED=true
ENV
echo "laravel/.env written"
