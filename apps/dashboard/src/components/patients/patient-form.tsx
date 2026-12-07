"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { apiFetch, ApiError } from "@/lib/api";
import { fieldErrors } from "@/lib/hooks";
import type { Patient, PatientRef } from "@/lib/types";
import { Button, Field, Input, Select, Textarea } from "../ui";

const SOURCES = ["friend", "outdoor_ads", "facebook", "instagram", "tiktok", "google", "doctor", "walk_in", "other"] as const;
// Checklists from the center's visitor sheet. Stored as the Arabic label, like typed entries.
const DISEASES = ["السكري", "ضغط الدم", "أمراض القلب", "أمراض الكبد", "أمراض الكلى", "أمراض الجهاز التنفسي", "أمراض الدم"];
const ALLERGIES = ["أدوية", "بنج", "طعام"];

type Flag = "has_allergies" | "takes_medications" | "had_surgery" | "had_complications" | "has_regular_doctor" | "visited_dentist_before" | "pregnant_or_nursing";

const list = (value: FormDataEntryValue | null) =>
  String(value ?? "")
    .split(/[,،]/)
    .map((s) => s.trim())
    .filter(Boolean);

/** Ticked boxes plus whatever was typed under "other". */
const picked = (f: FormData, name: string) => [...f.getAll(name).map(String), ...list(f.get(`${name}_other`))];

function YesNo({ label, value, onChange, error, children }: { label: string; value: boolean | null; onChange: (v: boolean) => void; error?: string; children?: ReactNode }) {
  const t = useTranslations("common");
  return (
    <fieldset className="sm:col-span-2 border-t border-border pt-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <legend className="text-sm font-medium">{label}</legend>
        <div className="flex gap-2">
          {([true, false] as const).map((v) => (
            <button
              key={String(v)}
              type="button"
              aria-pressed={value === v}
              onClick={() => onChange(v)}
              className={`rounded-lg border px-4 py-1.5 text-sm transition-colors ${
                value === v ? (v ? "border-primary bg-primary text-white" : "border-foreground/70 bg-surface-muted font-semibold") : "border-border hover:bg-surface-muted"
              }`}
            >
              {v ? t("yes") : t("no")}
            </button>
          ))}
        </div>
      </div>
      {error && <p className="mt-1 text-xs text-danger">{error}</p>}
      {value && children && <div className="mt-3 grid gap-3 sm:grid-cols-2">{children}</div>}
    </fieldset>
  );
}

function Checks({ name, options, selected }: { name: string; options: string[]; selected: string[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2 sm:col-span-2">
      {options.map((o) => (
        <label key={o} className="flex items-center gap-2 text-sm">
          <input type="checkbox" name={name} value={o} defaultChecked={selected.includes(o)} className="size-4 accent-[var(--primary)]" />
          {o}
        </label>
      ))}
    </div>
  );
}

export function PatientForm({ patient, onSaved }: { patient?: Patient; onSaved: (patient: Patient) => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [gender, setGender] = useState(patient?.gender ?? "");
  const [flags, setFlags] = useState<Record<Flag, boolean | null>>({
    has_allergies: patient?.has_allergies ?? (patient?.allergies?.length ? true : null),
    takes_medications: patient?.takes_medications ?? null,
    had_surgery: patient?.had_surgery ?? null,
    had_complications: patient?.had_complications ?? null,
    has_regular_doctor: patient?.has_regular_doctor ?? null,
    visited_dentist_before: patient?.visited_dentist_before ?? null,
    pregnant_or_nursing: patient?.pregnant_or_nursing ?? null,
  });
  const flag = (name: Flag) => ({ value: flags[name], onChange: (v: boolean) => setFlags((s) => ({ ...s, [name]: v })), error: errors[name] });
  const otherDiseases = (patient?.chronic_diseases ?? []).filter((d) => !DISEASES.includes(d));
  const otherAllergies = (patient?.allergies ?? []).filter((a) => !ALLERGIES.includes(a));
  // Possible duplicates by phone (409 from the API) and the body to resend if the user confirms.
  const [duplicates, setDuplicates] = useState<{ matches: (PatientRef & { birth_year: number | null })[]; body: Record<string, unknown> } | null>(null);

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiFetch<Patient>(patient ? `/patients/${patient.id}` : "/patients", { method: patient ? "PATCH" : "POST", body: JSON.stringify(body) }),
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ["patients"] });
      queryClient.invalidateQueries({ queryKey: ["patient", saved.id] });
      toast.success(t("common.saved"));
      onSaved(saved);
    },
    onError: (e, body) => {
      if (e instanceof ApiError && e.code === "possible_duplicate") {
        setDuplicates({ matches: (e.body as { matches: (PatientRef & { birth_year: number | null })[] }).matches, body });
        return;
      }
      setErrors(fieldErrors(e));
    },
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setErrors({});
    setDuplicates(null);
    const yes = (name: Flag) => flags[name] === true;
    save.mutate({
      full_name: String(f.get("full_name") ?? "").trim().replace(/\s+/g, " "),
      age: f.get("age") === "" || f.get("age") === null ? null : Number(f.get("age")),
      gender: gender || null,
      occupation: f.get("occupation") || null,
      address: f.get("address") || null,
      phone: f.get("phone"),
      phone_alt: f.get("phone_alt"),
      referral_source: f.get("referral_source") || null,
      chronic_diseases: picked(f, "chronic_diseases"),
      ...flags,
      pregnant_or_nursing: gender === "female" ? flags.pregnant_or_nursing : null,
      allergies: yes("has_allergies") ? picked(f, "allergies") : [],
      current_medications: yes("takes_medications") ? f.get("current_medications") || null : null,
      regular_doctor_name: yes("has_regular_doctor") ? f.get("regular_doctor_name") || null : null,
      regular_doctor_phone: yes("has_regular_doctor") ? f.get("regular_doctor_phone") || null : null,
      medical_notes: f.get("medical_notes") || null,
      notes: f.get("notes") || null,
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field label={t("patients.fullName")} hint={t("patients.fullNameHint")} error={errors.full_name} className="sm:col-span-2">
        <Input name="full_name" defaultValue={patient?.full_name} required autoFocus />
      </Field>
      <Field label={t("patients.age")} error={errors.age ?? errors.birth_year}>
        <Input name="age" type="number" min={0} max={120} defaultValue={patient?.age ?? ""} dir="ltr" />
      </Field>
      <Field label={t("patients.gender")} error={errors.gender}>
        <Select name="gender" value={gender} onChange={(e) => setGender(e.target.value)}>
          <option value="">—</option>
          <option value="male">{t("patients.male")}</option>
          <option value="female">{t("patients.female")}</option>
        </Select>
      </Field>
      <Field label={t("patients.phone")} error={errors.phone}>
        <Input name="phone" defaultValue={patient?.phone} required inputMode="tel" dir="ltr" />
      </Field>
      <Field label={t("patients.phoneAlt")} error={errors.phone_alt}>
        <Input name="phone_alt" defaultValue={patient?.phone_alt ?? ""} required inputMode="tel" dir="ltr" />
      </Field>
      <Field label={t("patients.occupation")} error={errors.occupation}>
        <Input name="occupation" defaultValue={patient?.occupation ?? ""} />
      </Field>
      <Field label={t("patients.address")} error={errors.address}>
        <Input name="address" defaultValue={patient?.address ?? ""} />
      </Field>
      <Field label={t("patients.referral")} error={errors.referral_source} className="sm:col-span-2">
        <Select name="referral_source" defaultValue={patient?.referral_source ?? ""}>
          <option value="">—</option>
          {SOURCES.map((s) => (
            <option key={s} value={s}>
              {t(`patients.sources.${s}`)}
            </option>
          ))}
        </Select>
      </Field>

      <fieldset className="sm:col-span-2 border-t border-border pt-3">
        <legend className="mb-2 text-sm font-medium">{t("patients.intake.diseases")}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <Checks name="chronic_diseases" options={DISEASES} selected={patient?.chronic_diseases ?? []} />
          <Field label={t("patients.intake.other")} hint={t("patients.commaHint")} error={errors.chronic_diseases} className="sm:col-span-2">
            <Input name="chronic_diseases_other" defaultValue={otherDiseases.join("، ")} />
          </Field>
        </div>
      </fieldset>
      <YesNo label={t("patients.intake.allergies")} {...flag("has_allergies")}>
        <Checks name="allergies" options={ALLERGIES} selected={patient?.allergies ?? []} />
        <Field label={t("patients.intake.other")} hint={t("patients.commaHint")} error={errors.allergies} className="sm:col-span-2">
          <Input name="allergies_other" defaultValue={otherAllergies.join("، ")} />
        </Field>
      </YesNo>
      <YesNo label={t("patients.intake.medications")} {...flag("takes_medications")}>
        <Field label={t("patients.intake.whichMedications")} error={errors.current_medications} className="sm:col-span-2">
          <Input name="current_medications" defaultValue={patient?.current_medications ?? ""} />
        </Field>
      </YesNo>
      <YesNo label={t("patients.intake.surgery")} {...flag("had_surgery")} />
      <YesNo label={t("patients.intake.complications")} {...flag("had_complications")} />
      <YesNo label={t("patients.intake.regularDoctor")} {...flag("has_regular_doctor")}>
        <Field label={t("patients.intake.doctorName")} error={errors.regular_doctor_name}>
          <Input name="regular_doctor_name" defaultValue={patient?.regular_doctor_name ?? ""} />
        </Field>
        <Field label={t("patients.intake.doctorPhone")} error={errors.regular_doctor_phone}>
          <Input name="regular_doctor_phone" defaultValue={patient?.regular_doctor_phone ?? ""} inputMode="tel" dir="ltr" />
        </Field>
      </YesNo>
      <YesNo label={t("patients.intake.dentistBefore")} {...flag("visited_dentist_before")} />
      {gender === "female" && <YesNo label={t("patients.intake.pregnant")} {...flag("pregnant_or_nursing")} />}

      <Field label={t("patients.medicalNotes")} className="sm:col-span-2">
        <Textarea name="medical_notes" defaultValue={patient?.medical_notes ?? ""} />
      </Field>
      <Field label={t("patients.notes")} className="sm:col-span-2">
        <Textarea name="notes" defaultValue={patient?.notes ?? ""} />
      </Field>
      {duplicates && (
        <div
          role="alert"
          tabIndex={-1}
          ref={(el) => el?.focus()}
          className="scroll-my-4 rounded-xl border border-warning/40 bg-warning-soft p-4 text-sm focus:outline-none sm:col-span-2"
        >
          <p className="flex items-center gap-2 font-semibold text-warning">
            <TriangleAlert className="size-4" />
            {t("patients.duplicateTitle")}
          </p>
          <p className="mt-1 text-foreground/80">{t("patients.duplicateHint")}</p>
          <ul className="mt-3 flex flex-col gap-2">
            {duplicates.matches.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2">
                <span>
                  <span className="font-medium">{m.full_name}</span>
                  <span className="ms-2 text-xs text-muted" dir="ltr">
                    {m.file_number} · {m.phone}
                  </span>
                </span>
                <Link href={`/patients/${m.id}`} className="text-sm font-medium text-primary hover:underline">
                  {t("patients.openFile")}
                </Link>
              </li>
            ))}
          </ul>
          <Button type="button" variant="secondary" size="sm" className="mt-3" loading={save.isPending} onClick={() => save.mutate({ ...duplicates.body, confirm_duplicate: true })}>
            {t("patients.createAnyway")}
          </Button>
        </div>
      )}
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" loading={save.isPending}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}
