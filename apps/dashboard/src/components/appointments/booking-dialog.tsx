"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { fieldErrors, useClinics, useDoctors } from "@/lib/hooks";
import type { PatientRef } from "@/lib/types";
import { Button, Dialog, Field, Input, Select, Textarea } from "../ui";
import { PatientPicker } from "../patients/patient-picker";

export type BookingDefaults = { date: string; time?: string; clinicId?: number; patient?: PatientRef | null };

const DURATIONS = [15, 30, 45, 60, 90, 120];

function addMinutes(date: string, time: string, minutes: number) {
  const d = new Date(`${date}T${time}`);
  d.setMinutes(d.getMinutes() + minutes);
  return `${date} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function BookingDialog({ defaults, onClose }: { defaults: BookingDefaults | null; onClose: () => void }) {
  const t = useTranslations();
  return (
    <Dialog open={!!defaults} onClose={onClose} title={t("appointments.new")}>
      {defaults && <BookingForm defaults={defaults} onDone={onClose} />}
    </Dialog>
  );
}

function BookingForm({ defaults, onDone }: { defaults: BookingDefaults; onDone: () => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const clinics = useClinics();
  const { data: doctors = [] } = useDoctors();
  const [patient, setPatient] = useState<PatientRef | null>(defaults.patient ?? null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const book = useMutation({
    mutationFn: (body: Record<string, unknown>) => apiFetch("/appointments", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      toast.success(t("common.saved"));
      onDone();
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const date = String(f.get("date"));
    const time = String(f.get("time"));
    setErrors({});
    if (!patient) return setErrors({ patient_id: t("appointments.patient") });
    book.mutate({
      patient_id: patient.id,
      doctor_id: Number(f.get("doctor_id")),
      clinic_id: Number(f.get("clinic_id")),
      starts_at: `${date} ${time}`,
      ends_at: addMinutes(date, time, Number(f.get("duration"))),
      notes: f.get("notes") || null,
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field label={t("appointments.patient")} error={errors.patient_id} className="sm:col-span-2">
        <PatientPicker value={patient} onChange={setPatient} />
      </Field>
      <Field label={t("appointments.doctor")} error={errors.doctor_id}>
        <Select name="doctor_id" required defaultValue="">
          <option value="" disabled>
            —
          </option>
          {doctors.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("appointments.clinic")} error={errors.clinic_id}>
        <Select name="clinic_id" required defaultValue={defaults.clinicId ?? clinics[0]?.id}>
          {clinics.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("appointments.date")}>
        <Input name="date" type="date" required defaultValue={defaults.date} dir="ltr" />
      </Field>
      <Field label={t("appointments.from")} error={errors.starts_at}>
        <Input name="time" type="time" required step={900} defaultValue={defaults.time ?? "10:00"} dir="ltr" />
      </Field>
      <Field label={t("appointments.duration")} error={errors.ends_at}>
        <Select name="duration" defaultValue={30}>
          {DURATIONS.map((m) => (
            <option key={m} value={m}>
              {t("common.minutes", { count: m })}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("appointments.notes")} className="sm:col-span-2">
        <Textarea name="notes" />
      </Field>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" loading={book.isPending}>
          {t("appointments.new")}
        </Button>
      </div>
    </form>
  );
}
