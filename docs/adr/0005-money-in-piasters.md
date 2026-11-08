# 0005. Money is stored in piasters

Date: 2026-11-08 · Status: accepted

## Decision
Every monetary column is an unsigned/signed BIGINT in piasters (1 EGP = 100). The API sends and receives integers in piasters; the UI formats them. No floats anywhere in money math; percentages are stored in basis points (20% = 2000).
