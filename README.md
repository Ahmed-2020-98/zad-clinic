# Zad Dental Center system

Operating system for Zad Dental Center (two branches, seven clinics). Spec: `.scratch/zad-system/spec.md`. Decisions: `docs/adr/`. Vocabulary: `GLOSSARY.md`.

**Plan and progress (Arabic):** [docs/ROADMAP.md](docs/ROADMAP.md): the 9 phases and 18 modules split into tasks, with status, acceptance criteria and what is waiting on the client.

| Part | Path | Stack |
|---|---|---|
| API | `backend/` | Laravel 13, MySQL 8, Sanctum (cookie), spatie permission & activity log, Pest |
| Dashboard | `apps/dashboard` | Next.js 16, Tailwind 4, TanStack Query, next-intl (ar/en, RTL) |
| Public site | `apps/site` | Next.js 16, static |
| Shared | `packages/ui`, `packages/api-client` | brand tokens; types generated from the API's OpenAPI |

## Run locally

Requirements: PHP 8.3+, Composer, MySQL 8+, Node 22+, pnpm 9.

```bash
cd backend && composer install && cp .env.example .env && php artisan key:generate
mysql -uroot -e "CREATE DATABASE zad CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
php artisan migrate --seed
cd .. && pnpm install
```

Start the API with upload limits large enough for 4 MB chunks (the CLI often has no php.ini):

```bash
cd backend/public && php -d upload_max_filesize=16M -d post_max_size=20M -S 127.0.0.1:8000 ../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php
```

Then `pnpm dev` (dashboard on :3000, site on :3001). For local work set `QUEUE_CONNECTION=sync` in `backend/.env`, or run `php artisan queue:work`.

Demo accounts (password `password`, development seed only): owner `01000000001` (asks to set up 2FA), admin `01000000002`, doctors `01000000003` / `01000000004`, reception `01000000005` (Monyet El-Nasr) / `01000000006` (Mansoura), assistant `01000000007`.

## Checks

```bash
pnpm test:api      # Pest
pnpm typecheck
pnpm lint
pnpm build
pnpm api:types     # regenerate packages/api-client after API changes
```

## Production notes (Hostinger Cloud)

Live system (the center's own Hostinger account): site https://zaddentalcenter.com, dashboard https://app.zaddentalcenter.com, API https://api.zaddentalcenter.com. The old trial environment on a7mdgmal.online is retired: every path redirects to the live system. Redeploy with one command (the API ships the last commit; the apps ship the working tree):

```bash
scripts/deploy-hostinger.sh all        # or: api | site | dashboard
```

Or from GitHub, without this machine: Actions → **Deploy** → Run workflow → pick the target (`.github/workflows/deploy.yml`). It runs the backend tests, typecheck and lint first and ships only the committed code; nothing deploys on push. Its secrets live in the repo's `production` environment and are set once by `scripts/ci-secrets.sh` (a deploy-only SSH key, the host, the target file and the Hostinger token, taken from this machine's own setup); add the printed public key in hPanel → SSH Access.

It needs ssh access to the hosting account (`ZAD_SSH_HOST`, an `~/.ssh/config` alias) and a Hostinger API token (`HOSTINGER_API_TOKEN` or `ZAD_TOKEN_FILE`). The Next apps are built locally as standalone output because Hostinger's build sandbox cannot run Turbopack's Tailwind step; the header of the script explains the details.

The account and domains come from `ZAD_TARGET_FILE` if set, else `scripts/targets/prod.env` when that file exists on this machine (the center's account), else `scripts/targets/demo.env` (the retired trial, which now builds redirect-only apps). A new Hostinger account, once:

1. In hPanel: add the domain, the `app.` and `api.` subdomains (the domain and `app.` as Node.js web apps, `api.` as PHP 8.4), a MySQL database, SSH access with your public key, and an API token.
2. Copy `scripts/targets/prod.env.example` to `prod.env` (git-ignored) and fill it in. The token and the database password go in the two files it names (`chmod 600`), never in the repository.
3. `ZAD_TARGET_FILE=scripts/targets/prod.env scripts/deploy-hostinger.sh setup`: the Laravel folder, a production `.env`, migrations, the production seed (roles, branches, catalogue; no demo data) and the two cron jobs.
4. Over ssh, create the owner yourself: `php artisan users:create-owner` (asks for the password without showing it).
5. `ZAD_TARGET_FILE=scripts/targets/prod.env scripts/deploy-hostinger.sh site`, then `dashboard`.


- PHP: `upload_max_filesize` ≥ 8M, `post_max_size` ≥ 10M.
- Queue: `QUEUE_CONNECTION=database`, cron every minute: `php artisan schedule:run` and `php artisan queue:work --stop-when-empty` (ADR 0008).
  On Hostinger write each cron as `/opt/alt/php84/usr/bin/php /home/USER/domains/API_DOMAIN/laravel/artisan schedule:run` (full path to artisan). A command that starts with `cd … &&` is saved but never runs there. The System health screen shows whether the scheduler ran in the last 5 minutes.
- Patient messages (P6): the scheduler sends due reminders every minute (`messages:send`). Production uses Wawp (ADR 0009): `MESSAGING_CHANNEL=wawp`, `WAWP_INSTANCE_ID`, `WAWP_ACCESS_TOKEN` and `WAWP_PER_MINUTE` (1 in the first week, then 3); the System health screen shows whether the number is linked. Local runs keep `MESSAGING_CHANNEL=log`. For the Cloud API set `MESSAGING_CHANNEL=whatsapp`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` and `MESSAGING_WHATSAPP_TEMPLATES` (see `config/messaging.php`).
- Backups (P8): `backup:database` runs nightly at 03:00 and keeps 30 days on the server. Once the center's Google Drive is connected (`backup:drive-connect`, see `docs/backup-drive.md`), each dump is also encrypted with `BACKUP_PASSPHRASE` and uploaded there (ADR 0010); restore a Drive copy with `backup:decrypt`.
- `APP_TIMEZONE=Africa/Cairo`: appointment times are clinic wall-clock times, and the dashboard shows them in Cairo time from any browser.
- Dashboard and API must share a parent domain; the dashboard proxies `/api` and `/sanctum` to `API_URL`.
- Medical file storage for production is still open (issue 09).
