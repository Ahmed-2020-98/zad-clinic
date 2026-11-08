"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { apiFetch, ApiError } from "@/lib/api";
import { fieldErrors } from "@/lib/hooks";
import type { Patient, PatientRef } from "@/lib/types";
import { Button, Field, Input, Select, Textarea } from "../ui";

const SOURCES = ["facebook", "instagram", "tiktok", "google", "friend", "doctor", "walk_in", "other"] as const;

const list = (value: FormDataEntryValue | null) =>
  String(value ?? "")
    .split(/[,،]/)
    .map((s) => s.trim())
    .filter(Boolean);

export function PatientForm({ patient, onSaved }: { patient?: Patient; onSaved: (patient: Patient) => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [errors, setErrors] = useState<Record<string, string>>({});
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
    save.mutate({
      full_name: f.get("full_name"),
      birth_year: f.get("birth_year") ? Number(f.get("birth_year")) : null,
      gender: f.get("gender") || null,
      phone: f.get("phone"),
      phone_alt: f.get("phone_alt") || null,
      referral_source: f.get("referral_source") || null,
      chronic_diseases: list(f.get("chronic_diseases")),
      allergies: list(f.get("allergies")),
      medical_notes: f.get("medical_notes") || null,
      notes: f.get("notes") || null,
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field label={t("patients.fullName")} error={errors.full_name} className="sm:col-span-2">
        <Input name="full_name" defaultValue={patient?.full_name} required autoFocus />
      </Field>
      <Field label={t("patients.phone")} error={errors.phone}>
        <Input name="phone" defaultValue={patient?.phone} required inputMode="tel" dir="ltr" />
      </Field>
      <Field label={t("patients.phoneAlt")} error={errors.phone_alt}>
        <Input name="phone_alt" defaultValue={patient?.phone_alt ?? ""} inputMode="tel" dir="ltr" />
      </Field>
      <Field label={t("patients.birthYear")} error={errors.birth_year}>
        <Input name="birth_year" type="number" min={1900} max={new Date().getFullYear()} defaultValue={patient?.birth_year ?? ""} dir="ltr" />
      </Field>
      <Field label={t("patients.gender")} error={errors.gender}>
        <Select name="gender" defaultValue={patient?.gender ?? ""}>
          <option value="">—</option>
          <option value="male">{t("patients.male")}</option>
          <option value="female">{t("patients.female")}</option>
        </Select>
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
      <Field label={t("patients.allergies")} hint={t("patients.commaHint")} error={errors.allergies}>
        <Input name="allergies" defaultValue={patient?.allergies?.join("، ") ?? ""} />
      </Field>
      <Field label={t("patients.diseases")} hint={t("patients.commaHint")} error={errors.chronic_diseases}>
        <Input name="chronic_diseases" defaultValue={patient?.chronic_diseases?.join("، ") ?? ""} />
      </Field>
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
