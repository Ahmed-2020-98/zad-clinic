## Agent skills

### Issue tracker

Issues live as local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix` (recorded as a `Status:` line in each issue file). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Project

Zad Dental Center system: Laravel API in `backend/`, Next.js apps in `apps/`, shared packages in `packages/`. Read `README.md` for running and checks, `.scratch/zad-system/spec.md` for scope, `docs/adr/` for decisions.

- Next.js here is 16.4: read `apps/*/node_modules/next/dist/docs/` before using an API you are unsure of. Signed-in dashboard pages are a server `page.tsx` that sets `instant = false` and renders a client `view.tsx`.
- Money in piasters, inventory as a ledger, medical files never deleted (ADRs 0004–0006).
- After changing API responses run `pnpm api:types`.
