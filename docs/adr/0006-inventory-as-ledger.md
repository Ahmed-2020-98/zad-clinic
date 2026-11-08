# 0006. Inventory is a ledger of movements

Date: 2026-11-08 · Status: accepted

## Decision
Stock is never an editable number. Every receipt, transfer, consumption and adjustment is an immutable movement row with quantity (fractional, DECIMAL) and unit cost of its purchase batch. On-hand quantity and value are derived. Stores form a tree per branch: main → sub → consumable per clinic; transfers between branches are allowed.

## Consequences
Inventory value for Zakat is exact per batch; corrections are new adjustment movements, never edits.
