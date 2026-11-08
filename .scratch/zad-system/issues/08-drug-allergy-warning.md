# 08. Warn when a prescribed drug conflicts with a recorded allergy
Status: needs-triage

Found while testing P2: the seeded patient is allergic to Penicillin and the surgery template contains Augmentin (amoxicillin + clavulanate, a penicillin). The prescription editor issued it without any warning.

Proposal: give each drug an optional `allergy_group` (penicillin, nsaid, sulfa, …), store patient allergies as the same groups (plus free text), warn in the editor and require the doctor to confirm; log the override in the activity log.

Needs a decision from Dr. Mohamed on the group list.
