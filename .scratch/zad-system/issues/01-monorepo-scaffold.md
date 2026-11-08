# 01. Monorepo scaffold
Status: closed (2026-11-08)

pnpm workspace with `backend/` (Laravel 13), `apps/dashboard`, `apps/site` (Next.js), `packages/ui` (tokens: petrol #02505F, gold #FFC352, IBM Plex Sans Arabic), `packages/api-client` (types generated from Scramble OpenAPI with openapi-typescript). Root scripts: `dev`, `build`, `lint`, `typecheck`, `api:types`.

**Done when** `pnpm dev` serves both apps, `php artisan serve` serves the API, and `pnpm api:types` regenerates types.
