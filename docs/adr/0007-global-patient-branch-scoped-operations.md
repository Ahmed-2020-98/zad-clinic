# 0007. One patient file, branch-scoped operations

Date: 2026-11-08 · Status: accepted

## Decision
Patients, their medical history, files and prescriptions are global across both branches. Appointments, visits, payments, installments, expenses, inventory, lab cases, tasks and leads carry a `branch_id` and are filtered by the user's current branch. Owner and admin can switch branch or see all. Doctors can belong to several branches with a schedule per branch.

Roles and permissions (spatie/laravel-permission) are global per user; branch access is a separate `branch_user` membership. Owner and admin implicitly see every branch. The dashboard sends the working branch in an `X-Branch-Id` header and the `branch` middleware rejects branches the user does not belong to.

_Revised 2026-11-08:_ the first draft used spatie "teams = branch". Roles never differ between branches here, so per-branch roles only added complexity; membership + global roles covers every case in the spec.
