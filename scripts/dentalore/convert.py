"""Reshape what we pull out of Dentalore into the CSV files `php artisan import:legacy` reads.

    python3 -I scripts/dentalore/convert.py <raw dir> <out dir>

The raw dir holds (see docs/migration.md for how each one is pulled):
  patients-all.json   every patient, from the patient list (Patients → Patients List)
  price-list.csv      the Base Price List (Settings → Price List)
  backup-*.xlsx       Dentalore backups (Settings → Backup); their Patient sheet adds gender,
                      occupation and a second phone, and their Appointments sheet gives the bookings

Writes patients.csv, procedures.csv, doctors.csv and appointments.csv. Standard library only.
"""
import csv
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from glob import glob

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from xlsx import load  # noqa: E402

try:
    from zoneinfo import ZoneInfo
    CAIRO = ZoneInfo("Africa/Cairo")
except Exception:  # pragma: no cover - very old Python
    CAIRO = timezone(timedelta(hours=2))

# Dentalore price-list categories → our procedure categories.
CATEGORIES = {
    "أطفال": "pediatric", "جراحة": "surgery", "تقويم": "orthodontic", "تركيبات ثابته": "prosthodontic",
    "أطقم متحركة": "prosthodontic", "تلميع وإزالة جير": "preventive", "حشوات": "restorative",
    "عصب": "endodontic", "كشف": "diagnostic", "زراعة": "surgery",
}
# Whole-mouth work is priced once, not per tooth.
MOUTH_CATEGORIES = {"diagnostic", "preventive", "orthodontic"}
# Dentalore names for procedures that already exist here under another name; ours keep their price.
ALIASES = {"عصب كامل": "علاج جذور", "تركيبة زيركون multilayer": "تركيبات زيركون مالتي لير"}
# The Mansoura branch has no branch of its own in Dentalore: it is booked under this provider.
MANSOURA_PROVIDERS = {"Mansouradrmohamed Abdelghani"}
# Two Dentalore providers that are the same doctor.
SAME_DOCTOR = {"Mansouradrmohamed Abdelghani": "Dr.Mohamed Abdelghani"}
# Our names for Dentalore providers who already have an account here.
DOCTOR_NAMES = {"Dr.Mohamed Abdelghani": "د. محمد عبدالغني"}
# Upcoming bookings worth carrying over; checked-out, cancelled and missed visits are history.
OPEN_STATUSES = {"Unconfirmed": "booked", "Confirmed": "booked", "Checked In": "booked"}


def local(value):
    """Dentalore JSON dates are UTC; the clinic works in Cairo time."""
    if not value:
        return None
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(CAIRO)


def sheet_dates(value):
    """Backup sheets write dates as 26/11/2026 15:31:42 in Cairo time."""
    if not value:
        return None
    return datetime.strptime(value.strip(), "%d/%m/%Y %H:%M:%S")


def phone(value):
    digits = re.sub(r"[^\d+]", "", value or "")
    return digits or None


def sheets(raw):
    """Rows of every sheet across all backups, keyed by header."""
    out = {}
    for path in sorted(glob(os.path.join(raw, "backup-*.xlsx"))):
        for name, rows in load(path):
            if not rows:
                continue
            head = rows[0]
            out.setdefault(name, []).extend({head[k]: v for k, v in r.items() if k in head} for r in rows[1:])
    return out


def write(path, header, rows):
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)
    print(f"{os.path.basename(path)}: {len(rows)} rows")


def patients(raw, out, backup):
    """Dentalore's file number (Id2) is not unique: 95 numbers belong to two patients each. The
    internal id is the key; the file number stays searchable. Returns file number → [(id, name)]."""
    extra = {}
    for r in backup.get("Patient", []):
        extra.setdefault(r.get("Id"), []).append(r)
    rows, numbers = [], {}
    for p in json.load(open(os.path.join(raw, "patients-all.json"), encoding="utf-8")):
        legacy, number, name = p["Id"], p["Id2"], " ".join(p["FullName"].split())
        numbers.setdefault(number, []).append((legacy, name))
        b = pick(extra.get(number, []), name)
        phones = [phone((p.get("Phone") or {}).get(k)) for k in ("Mobile", "Phone1", "Phone2")]
        phones += [phone(b.get(k)) for k in ("Mobile", "Home", "Work")]
        phones = list(dict.fromkeys(x for x in phones if x))
        # Birth dates are a calendar day saved as midnight in some offset; noon lands on the right day.
        born = local(p.get("BirthDate"))
        born = born and (born + timedelta(hours=12))
        gender = {"Male": "male", "Female": "female"}.get(b.get("Gender") or p.get("Gender") or "")
        registered = local(p.get("RegistrationDate"))
        rows.append([
            legacy, number, name,
            phones[0] if phones else "", phones[1] if len(phones) > 1 else "",
            born.year if born else "", gender or "",
            ((p.get("Address") or {}).get("Address1") or b.get("Address1") or "").strip(),
            (b.get("Occupation") or "").strip(),
            "، ".join(x for x in [p.get("Allergies"), p.get("MedicalAlerts")] if x),
            (b.get("Notes") or "").strip(),
            registered.strftime("%Y-%m-%d %H:%M:%S") if registered else "",
        ])
    write(os.path.join(out, "patients.csv"),
          ["legacy_id", "file_number", "full_name", "phone", "phone_alt", "birth_year", "gender", "address",
           "occupation", "allergies", "notes", "created_at"], rows)
    return numbers


def same_name(a, b):
    return " ".join((a or "").split()) == " ".join((b or "").split())


def pick(candidates, name):
    """The backup row for a patient: by file number, and by name when the number is shared."""
    if len(candidates) == 1:
        return candidates[0]
    return next((c for c in candidates if same_name(" ".join(filter(None, [c.get("FirstName"), c.get("MiddleName"), c.get("LastName")])), name)), {})


def procedures(raw, out):
    rows = []
    with open(os.path.join(raw, "price-list.csv"), encoding="utf-8") as f:
        for r in csv.DictReader(f):
            category = CATEGORIES.get(r["category"].strip(), "other")
            name = r["name"].strip()
            scope = "mouth" if category in MOUTH_CATEGORIES or name.startswith("GA") else "tooth"
            rows.append([
                r["legacy_id"], ALIASES.get(name, name), name, category, scope,
                r["current_amount"].replace(",", ""), "1" if r["category"].strip() == "زراعة" else "0",
                "1" if name in ALIASES else "0",
            ])
    write(os.path.join(out, "procedures.csv"),
          ["legacy_id", "name_ar", "name_en", "category", "scope", "price", "is_implant", "keep_price"], rows)


def doctors_and_appointments(out, backup, today, numbers):
    doctors, rows, unmatched = {}, [], 0
    for a in backup.get("Appointments", []):
        provider = (a.get("Provider") or "").strip()
        starts = sheet_dates(a.get("VisitDate"))
        status = OPEN_STATUSES.get(a.get("Status") or "")
        if not provider or not starts or not status or starts.date() < today:
            continue
        candidates = numbers.get(a.get("PatientId"), [])
        patient = candidates[0][0] if len(candidates) == 1 else next(
            (i for i, n in candidates if same_name(n, a.get("PatientName"))), None)
        if not patient:
            unmatched += 1
            continue
        doctor = SAME_DOCTOR.get(provider, provider)
        doctors[doctor] = DOCTOR_NAMES.get(doctor, doctor)
        key = f"{a.get('PatientId')}:{starts:%Y%m%d%H%M}:{doctor}"
        rows.append([
            key, patient, doctor, "MS" if provider in MANSOURA_PROVIDERS else "MN",
            starts.strftime("%Y-%m-%d %H:%M:%S"), a.get("Length") or "30", status,
            (a.get("TreatmentPlanProcedures") or a.get("InitialProcedures") or "").strip(),
        ])
    rows = list({r[0]: r for r in rows}.values())
    write(os.path.join(out, "doctors.csv"), ["legacy_id", "name"], sorted(doctors.items()))
    if unmatched:
        print(f"appointments: {unmatched} skipped, patient not found by file number and name")
    write(os.path.join(out, "appointments.csv"),
          ["legacy_id", "patient_legacy_id", "doctor_legacy_id", "branch_code", "starts_at", "minutes", "status", "notes"],
          sorted(rows, key=lambda r: r[4]))


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    raw, out = sys.argv[1], sys.argv[2]
    os.makedirs(out, exist_ok=True)
    backup = sheets(raw)
    numbers = patients(raw, out, backup)
    procedures(raw, out)
    doctors_and_appointments(out, backup, datetime.now(CAIRO).date(), numbers)


if __name__ == "__main__":
    main()
