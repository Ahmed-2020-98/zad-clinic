# 0002. One monorepo

Date: 2026-11-08 · Status: accepted

## Decision
`backend/`, `apps/site`, `apps/dashboard`, `packages/ui`, `packages/api-client` live in one git repo; JavaScript packages are a pnpm workspace.

## Consequences
An API change and the UI change that uses it ship in one commit; generated types are always in sync.
