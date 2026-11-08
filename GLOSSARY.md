# Glossary

Use these terms in code, issues, tests and UI. Code identifiers use the English term; the UI uses the Arabic one.

| English (code) | العربية (UI) | Meaning |
|---|---|---|
| Branch | فرع | One of the center's locations (Monyet El-Nasr, Mansoura). Operational data is scoped to a branch. |
| Clinic | عيادة | A treatment room inside a branch (7 in total). An appointment books a clinic. |
| Patient | مريض | A person with one global file shared by both branches. |
| Medical history | التاريخ الطبي | The patient's disease and allergy form. |
| Referral source | مصدر المعرفة | How the patient heard about the center (Facebook, friend, Google…). |
| Appointment | موعد | A booked time slot for a patient with a doctor in a clinic. |
| Visit | زيارة | What actually happens on the day: arrival, start, end, outcome. One appointment produces at most one visit; walk-ins create a visit without an appointment. |
| Visit status | حالة الزيارة | `booked` → `arrived` → `in_progress` → `checked_out` → `completed` or `needs_follow_up` (plus `cancelled`, `no_show`). |
| Wait time | وقت الانتظار | `started_at − arrived_at` of a visit. |
| Medical file | ملف طبي | An uploaded document: panorama, CBCT, photo (before/after), STL, DICOM, other. Never deleted. |
| Prescription | روشتة | Drugs with dosages issued to a patient by a doctor. |
| Prescription template | قالب روشتة | A saved set of drugs (e.g. surgery prescription). |
| Procedure | إجراء | A priced catalog item (crown, root canal…) performed on a tooth/surface. |
| Treatment plan | خطة العلاج | Numbered, reorderable list of diagnosed procedures for a patient. |
| Diagnosed by / performed by | شخّص / نفّذ | The doctors recorded on a procedure. |
| Lab case | حالة معمل | Work sent to an external lab, tracked sent → received → delivered to patient. |
| Doctor earnings | مستحقات الطبيب | What a doctor is owed per their compensation scheme. |
| Compensation scheme | نظام الحساب | % after lab deduction, fixed salary + target bonus, fixed salary, or per piece. |
| Center profit | ربح المركز | Procedure price − lab cost − doctor earnings. |
| Patient ledger | حساب المريض | All charges, payments and discounts for a patient. |
| Pay-before-service override | استثناء الدفع | A logged permission to record a procedure before payment, with a reason. |
| Installment plan | خطة تقسيط | A schedule of dues for a patient balance. |
| Store | مخزن | Inventory location: `main` (رئيسي) and `sub` (فرعي) per branch, `consumable` (مستهلك) per clinic. |
| Stock movement | حركة مخزن | Immutable ledger row: receipt, transfer, consumption, adjustment. |
| Lead | عميل محتمل | A prospective patient (e.g. from the website booking form) tracked in the CRM. |
| Leakage alert | تنبيه التسرّب | Daily alert for an open ortho/implant case 30 days without an appointment, or an overdue installment. |
| Piasters | قروش | Money unit stored in the database (1 EGP = 100). |
| FDI number | رقم السن (FDI) | Tooth numbering: 11–48 permanent, 51–85 primary. |
