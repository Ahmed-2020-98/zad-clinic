# 0008. Polling instead of WebSockets

Date: 2026-11-08 · Status: accepted

## Context
Hostinger Cloud (shared cloud hosting) cannot keep a long-running process such as Laravel Reverb or a queue supervisor.

## Decision
Live screens (waiting room, doctor's "patient arrived" alert) poll the API every few seconds with TanStack Query. Queues use the database driver and run from cron (`schedule:run` and `queue:work --stop-when-empty`).

## Consequences
A few seconds of delay on alerts, acceptable for a clinic. Switching to WebSockets later only touches the live screens.
