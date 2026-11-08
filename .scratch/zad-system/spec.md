# Spec: نظام إدارة مركز زاد لطب الأسنان

Source: proposal P-2026-0004 (Coder Nation, 4 Nov 2026), requirements meetings with Dr. Mohamed Abdelghany on 1–2 Nov 2026, and the technical decisions agreed on 8 Nov 2026 (see `docs/adr/`).

## Goal

One operating system for Zad Dental Center (two branches: Monyet El-Nasr and Mansoura, seven clinics) that replaces Dentalore, Google Sheets, ClickUp and manual WhatsApp follow-up. It covers the whole case lifecycle: booking, diagnosis, pay-before-service, lab, doctor earnings, inventory deduction, follow-up and reviews.

## Problems it solves

- Patient files (scans/STL, X-rays) are scattered across devices and get lost.
- Lab cases go missing (sent? arrived? returned?).
- Orthodontic cases disappear for months unnoticed (liability and lost revenue).
- No instant answers: how many ortho cases started this month, who has an overdue installment.
- Patients wait long without the doctor knowing they arrived.
- Expenses and doctor earnings are calculated manually, each doctor has a different scheme.
- Dentalore has no consumable store; one syringe that serves 4–5 patients is deducted wrongly, while inventory value feeds the Zakat calculation.

## Architecture (summary)

- `backend/`: Laravel 13 REST API, MySQL 8, Sanctum cookie auth, spatie permission (team = branch), activity log.
- `apps/dashboard/`: Next.js operating dashboard (Arabic RTL default + English, light/dark).
- `apps/site/`: Next.js public website (static) with a booking-request form → CRM lead.
- `packages/api-client/`: types generated from the API's OpenAPI document.
- Files on Google Drive behind a swappable Laravel filesystem disk.

## Roles

| Role | Scope |
|---|---|
| Owner (مالك) | Everything across all branches, including center profit. |
| Admin (أدمن) | Everything except managing the owner/admins and the profit report. |
| Doctor (طبيب) | Own patients and cases, dental chart, prescriptions, own earnings and tasks. |
| Reception (استقبال) | Appointments, collections, installments, labs and leads in their branch. |
| Assistant (مساعدة) | Inventory pulls and refills, image uploads, daily tasks. |

Roles and permissions are data (editable in settings), seeded with these five. 2FA is mandatory for owner and admin.

## Branch scoping

- **Global**: patients, medical history, medical files, prescriptions, drug catalog, procedure catalog, users.
- **Branch-scoped**: appointments, visits, payments, installments, expenses, inventory, lab cases, tasks, leads.
- A doctor may belong to several branches with a schedule per branch and clinic.

## Modules

| ID | Module | Phase |
|---|---|---|
| M-01 | Patient file & medical history: quadruple name, age (stored as birth year), two mobiles, referral source, disease/allergy form, notes | P2 |
| M-02 | Appointments & visit status: arrived → in with doctor → out → complete / needs follow-up; wait time; audible alert to doctor; no double booking of the same clinic | P2 |
| M-03 | Digital medical file: panorama, CBCT, before/after photos, STL/DICOM, permanent archive | P2 |
| M-04 | Dental chart & treatment plan: procedure per tooth and surface (FDI incl. primary teeth), who diagnosed and who performed, numbered reorderable plan, priced procedure catalog | P3 |
| M-05 | Orthodontics: stages per arch, wire from list (12/14/16/18, 16×22 … 19×25, NiTi or SS), alert after 30 days without appointment | P3 |
| M-06 | Prescription: drugs with preset dosages, templates (surgery prescription), printing | P2 |
| M-07 | Accounts & collection: patient ledger, pay before service, invoice, discounts | P3 |
| M-08 | Installments: plans, monthly expected collection, overdue alert until collected | P4 |
| M-09 | Doctor earnings: % after lab deduction, fixed salary + target bonus, fixed salary, or per piece; center profit per case | P4 |
| M-10 | Labs: multiple labs each with a price list; track case from sent to received by patient | P4 |
| M-11 | Expenses: rent, utilities, suppliers, marketing, payables; monthly export | P4 |
| M-12 | Inventory & purchasing: main / sub / consumable levels, automatic fractional deduction per procedure, reorder level, purchase orders, total stock value | P5 |
| M-13 | WhatsApp messages: booking confirmation, reminders 24h and 2h before, welcome, post-procedure instructions, Google Maps review after first visit, survey after last visit | P6 |
| M-14 | HR & tasks: employee file and contract, recurring tasks (received → started → done), performance report | P7 |
| M-15 | CRM & directory: leads and their source, supplier and technician directory | P7 |
| M-16 | Reports: by case type, doctor and branch for any period, revenue per doctor | P8 |
| M-17 | Data migration: full import from Dentalore since 2020 on cut-over day | P8 |
| M-18 | Platform: permissions by role and branch, Arabic/English UI, audit log, daily backup | P1–P2 |

## Critical paths

1. **Visit cycle**: booking (confirmation + reminders) → arrival logged at reception → doctor starts (wait time = start − arrival) → out (post-procedure instructions) → complete (survey) or follow-up (book next visit).
2. **Procedure to profit**: diagnosis → execution (opens a lab case if needed) → doctor earnings per their scheme → center profit. Example: crown 1000 − lab 200 = 800 × 20% = 160 to doctor, 640 to center.
3. **Inventory**: closing a procedure deducts its components from the clinic's consumable store → consumable is refilled from the branch sub store → sub store from the branch main store → purchase order when an item falls below its reorder level.
4. **Leakage prevention**: daily alert for every open ortho or implant case with 30 days without an appointment, and every overdue installment; the alert stays until an appointment is booked or the collection is recorded.

## Design rules

- Inventory is a ledger of movements, never an edited number; every purchase batch keeps its price so the Zakat valuation is right.
- Money is stored in piasters (integer).
- Age is stored as birth year so it does not go stale.
- Medical files are never deleted automatically.
- Every financial or medical change is written to the activity log.
- Pay-before-service: recording a procedure without payment shows a warning; reception or admin may override with a reason that is logged.

## Non-functional requirements

- Arabic (RTL) and English UI; each user picks a language, Arabic is the default.
- Daily screens open in under 2 seconds.
- Daily backup kept 30 days, with a restore drill before launch.
- HTTPS, permissions by role and branch, 2FA for owner and admin.
- Health data is sensitive; no data leaves the system.

## Phases and acceptance criteria

| Phase | Content | Acceptance |
|---|---|---|
| P1 | Approval & setup: BRD, staging environment, Dentalore sample | — |
| P2 | Patient, visit, medical file, prescription (first demo end of week 2) | A full visit cycle with computed wait time; an STL file uploaded and opened |
| P3 | Dental chart, orthodontics, collection | Diagnose 4 procedures and reorder them; record an ortho stage; patient balance matches the invoice |
| P4 | Finance | Doctor earnings for a trial month match the manual calculation |
| P5 | Inventory | Four root canal cases deduct one syringe |
| P6 | Messages | A trial booking receives confirmation and both reminders on time |
| P7 | HR, tasks, CRM | — |
| P8 | Reports, migration, launch | Patient count and total payments after migration match Dentalore |
| P9 | Post-launch support (4 weeks) | — |

## Out of scope

Chatbot, AI voice satisfaction analysis, patient mobile app/portal and online payment, Meta Ads API, e-invoicing with the tax authority, direct VATECH integration, third-party costs (hosting, WhatsApp, storage, domain).

## Open questions (client)

- Is the "Al-Gamaa district" branch the same as "Mansoura"?
- Google Workspace or plain Gmail for Drive?
- WhatsApp provider (decide before week 8).
- Domain and exact Hostinger Cloud plan (must support Node.js apps).
- Cut-over day from Dentalore.
