"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, CalendarPlus, ChevronLeft, DoorOpen, LogIn, LogOut, UserPlus } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { BookingDialog, type BookingDefaults } from "@/components/appointments/booking-dialog";
import { PatientPicker } from "@/components/patients/patient-picker";
import { Badge, Button, Card, Dialog, EmptyState, Field, PageHeader, Select, Spinner } from "@/components/ui";
import { VisitStatusBadge, WaitTime } from "@/components/visits/visit-status";
import { apiFetch, ApiError } from "@/lib/api";
import { formatDateTime, formatTime, isoDate } from "@/lib/format";
import { fieldErrors, useClinics, useDoctors } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { Appointment, PatientRef, Visit, VisitStatus } from "@/lib/types";

/** Reception board: today's appointments and the live visit flow of the branch. */
export function TodayView() {
  const t = useTranslations();
  const { can, locale, branch } = useSession();
  const queryClient = useQueryClient();
  const [booking, setBooking] = useState<BookingDefaults | null>(null);
  const [walkIn, setWalkIn] = useState(false);
  const today = isoDate();

  const appointments = useQuery({
    queryKey: ["appointments", branch?.id, today],
    queryFn: () => apiFetch<Appointment[]>(`/appointments?from=${today}&to=${today}`),
    // The assistant follows the visit board but has no access to the appointment book.
    enabled: can("appointments.view"),
    refetchInterval: 30_000,
  });
  const visits = useQuery({
    queryKey: ["visits", branch?.id, today],
    queryFn: () => apiFetch<Visit[]>(`/visits?date=${today}`),
    refetchInterval: 10_000,
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["appointments"] });
    queryClient.invalidateQueries({ queryKey: ["visits"] });
  };
  const onError = (e: unknown) => toast.error(e instanceof ApiError ? e.message : t("common.error"));

  const checkIn = useMutation({ mutationFn: (id: number) => apiFetch(`/appointments/${id}/check-in`, { method: "POST" }), onSuccess: refresh, onError });
  const move = useMutation({
    mutationFn: ({ id, status }: { id: number; status: VisitStatus }) => apiFetch(`/visits/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
    onSuccess: refresh,
    onError,
  });

  const groups: { key: string; statuses: VisitStatus[]; title: string }[] = [
    { key: "waiting", statuses: ["arrived"], title: t("visits.waiting") },
    { key: "inside", statuses: ["in_progress"], title: t("visits.inside") },
    { key: "out", statuses: ["checked_out"], title: t("visits.out") },
    { key: "closed", statuses: ["completed", "needs_follow_up"], title: t("visits.closed") },
  ];
  const upcoming = (appointments.data ?? []).filter((a) => a.status === "booked");
  // Same query as the menu badge, so it is fetched once.
  const followUps = useQuery({
    queryKey: ["follow-ups", "count", branch?.id],
    queryFn: () => apiFetch<{ total: number }>("/follow-ups/count"),
    enabled: !!branch && can("followups.view"),
    refetchInterval: 300_000,
  });

  return (
    <>
      <PageHeader
        title={t("visits.board")}
        actions={
          <>
            {can("visits.manage") && (
              <Button variant="secondary" onClick={() => setWalkIn(true)}>
                <UserPlus className="size-4" />
                {t("visits.walkIn")}
              </Button>
            )}
            {can("appointments.manage") && (
              <Button onClick={() => setBooking({ date: today })}>
                <CalendarPlus className="size-4" />
                {t("appointments.new")}
              </Button>
            )}
          </>
        }
      >
        <p className="text-sm text-muted">{formatDateTime(new Date(), locale, { weekday: "long", day: "numeric", month: "long" })}</p>
      </PageHeader>

      {!!followUps.data?.total && (
        <Link
          href="/follow-ups"
          className="mb-5 flex items-center gap-3 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger transition-colors hover:border-danger/60"
        >
          <BellRing className="size-5 shrink-0" aria-hidden />
          <span>
            <strong className="text-base tabular-nums">{followUps.data.total}</strong> {t("followUps.todayHint")}
          </span>
          <span className="ms-auto inline-flex items-center gap-1 font-medium">
            {t("followUps.today")}
            <ChevronLeft className="size-4 ltr:rotate-180" aria-hidden />
          </span>
        </Link>
      )}

      <div className={can("appointments.view") ? "grid gap-6 xl:grid-cols-[22rem_1fr]" : "grid gap-6"}>
        {can("appointments.view") && (
        <Card className="p-4">
          <h2 className="mb-3 font-semibold">
            {t("appointments.title")} <Badge>{upcoming.length}</Badge>
          </h2>
          {appointments.isLoading ? (
            <Spinner />
          ) : upcoming.length === 0 ? (
            <EmptyState>{t("common.empty")}</EmptyState>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {upcoming.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0 text-sm">
                    <Link href={`/patients/${a.patient.id}`} className="block truncate font-medium hover:underline">
                      {a.patient.full_name}
                    </Link>
                    <span className="text-xs text-muted">
                      {formatTime(a.starts_at, locale)} · {a.doctor.name} · {a.clinic.name}
                    </span>
                  </div>
                  {can("visits.manage") && (
                    <Button size="sm" variant="accent" onClick={() => checkIn.mutate(a.id)} loading={checkIn.isPending && checkIn.variables === a.id}>
                      <LogIn className="size-4 rtl:-scale-x-100" />
                      {t("appointments.checkIn")}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          {groups.map((group) => {
            const list = (visits.data ?? []).filter((v) => group.statuses.includes(v.status));
            return (
              <Card key={group.key} className="p-4">
                <h2 className="mb-3 flex items-center gap-2 font-semibold">
                  {group.title} <Badge>{list.length}</Badge>
                </h2>
                {visits.isLoading ? (
                  <Spinner />
                ) : list.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted">—</p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {list.map((v) => (
                      <li key={v.id} className="rounded-lg border border-border p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 text-sm">
                            <Link href={`/patients/${v.patient.id}`} className="block truncate font-medium hover:underline">
                              {v.patient.full_name}
                            </Link>
                            <span className="text-xs text-muted">
                              {v.doctor.name} · {v.clinic.name} · {t("visits.arrivedAt")} {formatTime(v.arrived_at, locale)}
                            </span>
                          </div>
                          <VisitStatusBadge status={v.status} />
                        </div>
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span>
                            {t("visits.wait")}: <WaitTime seconds={v.wait_seconds} />
                          </span>
                          {can("visits.manage") && (
                            <div className="flex gap-1">
                              {v.status === "arrived" && (
                                <Button size="sm" variant="secondary" onClick={() => move.mutate({ id: v.id, status: "in_progress" })}>
                                  <DoorOpen className="size-4" />
                                  {t("visits.start")}
                                </Button>
                              )}
                              {v.status === "in_progress" && (
                                <Button size="sm" variant="secondary" onClick={() => move.mutate({ id: v.id, status: "checked_out" })}>
                                  <LogOut className="size-4 rtl:-scale-x-100" />
                                  {t("visits.checkOut")}
                                </Button>
                              )}
                              {v.status === "checked_out" && (
                                <>
                                  <Button size="sm" variant="secondary" onClick={() => move.mutate({ id: v.id, status: "completed" })}>
                                    {t("visits.complete")}
                                  </Button>
                                  <Button
                                    size="sm"
                                    onClick={() => {
                                      move.mutate({ id: v.id, status: "needs_follow_up" });
                                      if (can("appointments.manage")) setBooking({ date: today, patient: v.patient });
                                    }}
                                  >
                                    {t("visits.followUp")}
                                  </Button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            );
          })}
        </div>
      </div>

      <BookingDialog defaults={booking} onClose={() => setBooking(null)} />
      <WalkInDialog open={walkIn} onClose={() => setWalkIn(false)} onSaved={refresh} />
    </>
  );
}

function WalkInDialog({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations();
  const clinics = useClinics();
  const { data: doctors = [] } = useDoctors();
  const [patient, setPatient] = useState<PatientRef | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => apiFetch("/visits", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      onSaved();
      setPatient(null);
      onClose();
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (!patient) return setErrors({ patient_id: t("appointments.patient") });
    save.mutate({ patient_id: patient.id, doctor_id: Number(f.get("doctor_id")), clinic_id: Number(f.get("clinic_id")) });
  }

  return (
    <Dialog open={open} onClose={onClose} title={t("visits.walkIn")}>
      <form onSubmit={submit} className="grid gap-4">
        <Field label={t("appointments.patient")} error={errors.patient_id}>
          <PatientPicker value={patient} onChange={setPatient} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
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
            <Select name="clinic_id" required>
              {clinics.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="flex justify-end">
          <Button type="submit" loading={save.isPending}>
            {t("common.save")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
