"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { fieldErrors, useClinics, useDoctors } from "@/lib/hooks";
import type { Availability, PatientRef } from "@/lib/types";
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
  const [doctorId, setDoctorId] = useState<number | "">("");
  // null = not chosen yet: fall back to the first free slot once the doctor's times load.
  const [chosenClinic, setClinicId] = useState<number | null>(defaults.clinicId ?? null);
  const [date, setDate] = useState(defaults.date);
  const [chosenTime, setTime] = useState<string | null>(defaults.time ?? null);
  const [duration, setDuration] = useState(30);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Free times in the doctor's weekly hours (M-02); manual times stay possible for exceptions.
  const availability = useQuery({
    queryKey: ["availability", doctorId, date, duration],
    queryFn: () => apiFetch<Availability>(`/availability?doctor_id=${doctorId}&date=${date}&duration=${duration}`),
    enabled: !!doctorId && /^\d{4}-\d{2}-\d{2}$/.test(date),
  });

  const windows = availability.data?.windows ?? [];
  const slots = availability.data?.slots ?? [];
  const firstSlot = chosenTime === null ? slots[0] : undefined;
  const time = chosenTime ?? firstSlot?.time ?? "10:00";
  const clinicId = chosenClinic ?? firstSlot?.clinic_ids[0] ?? clinics[0]?.id;

  const book = useMutation({
    mutationFn: (body: Record<string, unknown>) => apiFetch("/appointments", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      queryClient.invalidateQueries({ queryKey: ["availability"] });
      toast.success(t("common.saved"));
      onDone();
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setErrors({});
    if (!patient) return setErrors({ patient_id: t("appointments.patient") });
    book.mutate({
      patient_id: patient.id,
      doctor_id: Number(doctorId),
      clinic_id: Number(clinicId),
      starts_at: `${date} ${time}`,
      ends_at: addMinutes(date, time, duration),
      notes: f.get("notes") || null,
    });
  }

  function pickSlot(slot: Availability["slots"][number]) {
    setTime(slot.time);
    if (!clinicId || !slot.clinic_ids.includes(clinicId)) setClinicId(slot.clinic_ids[0]);
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field label={t("appointments.patient")} error={errors.patient_id} className="sm:col-span-2">
        <PatientPicker value={patient} onChange={setPatient} />
      </Field>
      <Field label={t("appointments.doctor")} error={errors.doctor_id}>
        <Select required value={doctorId} onChange={(e) => setDoctorId(e.target.value ? Number(e.target.value) : "")}>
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
      <Field label={t("appointments.date")}>
        <Input type="date" required value={date} onChange={(e) => setDate(e.target.value)} dir="ltr" />
      </Field>
      <Field label={t("appointments.duration")} error={errors.ends_at}>
        <Select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
          {DURATIONS.map((m) => (
            <option key={m} value={m}>
              {t("common.minutes", { count: m })}
            </option>
          ))}
        </Select>
      </Field>

      {doctorId !== "" && (
        <div className="rounded-xl border border-border bg-surface-muted/60 p-3 sm:col-span-2" aria-live="polite">
          <p className="mb-2 text-sm font-medium">{t("appointments.slots")}</p>
          {availability.isLoading ? (
            <p className="text-sm text-muted">{t("common.loading")}</p>
          ) : windows.length === 0 ? (
            <p className="text-sm text-muted">{t("appointments.noHours")}</p>
          ) : (
            <>
              <p className="mb-2 text-xs text-muted">{t("appointments.hours", { hours: windows.map((w) => `${w.starts_at}–${w.ends_at}`).join("، ") })}</p>
              {slots.length === 0 ? (
                <p className="text-sm text-warning">{t("appointments.noSlots")}</p>
              ) : (
                <div className="flex max-h-36 flex-wrap gap-2 overflow-y-auto" dir="ltr">
                  {slots.map((slot) => (
                    <button
                      key={slot.time}
                      type="button"
                      onClick={() => pickSlot(slot)}
                      aria-pressed={time === slot.time}
                      className={`min-h-9 rounded-lg border px-3 text-sm tabular-nums transition-colors ${time === slot.time ? "border-primary bg-primary text-primary-foreground" : "border-border bg-surface hover:border-primary"}`}
                    >
                      {slot.time}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      <Field label={t("appointments.from")} error={errors.starts_at}>
        <Input type="time" required step={900} value={time} onChange={(e) => setTime(e.target.value)} dir="ltr" />
      </Field>
      <Field label={t("appointments.clinic")} error={errors.clinic_id}>
        <Select required value={clinicId} onChange={(e) => setClinicId(Number(e.target.value))}>
          {clinics.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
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
