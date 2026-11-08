"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { BookingDialog, type BookingDefaults } from "@/components/appointments/booking-dialog";
import { Badge, Button, Card, cx, Dialog, Input, PageHeader, Spinner } from "@/components/ui";
import { apiFetch, ApiError } from "@/lib/api";
import { formatTime, isoDate } from "@/lib/format";
import { useClinics } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { Appointment } from "@/lib/types";

const START_HOUR = 9;
const END_HOUR = 23;
const SLOT_MINUTES = 30;
const SLOT_PX = 44;

const minutesOfDay = (iso: string) => {
  const d = new Date(iso);
  return d.getHours() * 60 + d.getMinutes();
};

const STATUS_STYLE: Record<string, string> = {
  booked: "border-primary/40 bg-primary/10",
  attended: "border-success/40 bg-success-soft",
  cancelled: "border-border bg-surface-muted opacity-60 line-through",
  no_show: "border-danger/40 bg-danger-soft opacity-70",
};

/** Day view: one column per clinic of the current branch (M-02). */
export function AppointmentsView() {
  const t = useTranslations();
  const { can, locale, branch } = useSession();
  const clinics = useClinics();
  const queryClient = useQueryClient();
  const [date, setDate] = useState(isoDate());
  const [booking, setBooking] = useState<BookingDefaults | null>(null);
  const [selected, setSelected] = useState<Appointment | null>(null);

  const { data = [], isLoading } = useQuery({
    queryKey: ["appointments", branch?.id, date],
    queryFn: () => apiFetch<Appointment[]>(`/appointments?from=${date}&to=${date}`),
    refetchInterval: 30_000,
  });

  const update = useMutation({
    mutationFn: ({ id, path, body }: { id: number; path?: string; body?: object }) =>
      apiFetch(`/appointments/${id}${path ?? ""}`, { method: path ? "POST" : "PATCH", body: body ? JSON.stringify(body) : undefined }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      queryClient.invalidateQueries({ queryKey: ["visits"] });
      setSelected(null);
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t("common.error")),
  });

  const shift = (days: number) => {
    const d = new Date(`${date}T00:00`);
    d.setDate(d.getDate() + days);
    setDate(isoDate(d));
  };

  const slots = Array.from({ length: ((END_HOUR - START_HOUR) * 60) / SLOT_MINUTES }, (_, i) => START_HOUR * 60 + i * SLOT_MINUTES);
  const label = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

  return (
    <>
      <PageHeader
        title={t("appointments.title")}
        actions={
          <>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" onClick={() => shift(-1)} aria-label={t("common.previous")}>
                <ChevronRight className="size-4 ltr:rotate-180" />
              </Button>
              <Input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="w-40" dir="ltr" />
              <Button variant="ghost" size="sm" onClick={() => shift(1)} aria-label={t("common.next")}>
                <ChevronLeft className="size-4 ltr:rotate-180" />
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setDate(isoDate())}>
                {t("common.today")}
              </Button>
            </div>
            {can("appointments.manage") && (
              <Button onClick={() => setBooking({ date })}>
                <CalendarPlus className="size-4" />
                {t("appointments.new")}
              </Button>
            )}
          </>
        }
      />

      <Card className="overflow-x-auto">
        {isLoading ? (
          <Spinner />
        ) : (
          <div className="grid min-w-[640px]" style={{ gridTemplateColumns: `4rem repeat(${clinics.length}, minmax(9rem, 1fr))` }}>
            <div className="sticky top-0 border-b border-border bg-surface" />
            {clinics.map((c) => (
              <div key={c.id} className="sticky top-0 z-10 border-b border-s border-border bg-surface px-3 py-2 text-center text-sm font-semibold">
                {c.name}
              </div>
            ))}

            <div className="relative">
              {slots.map((m) => (
                <div key={m} style={{ height: SLOT_PX }} className="border-b border-border/60 px-2 pt-1 text-[11px] text-muted" dir="ltr">
                  {m % 60 === 0 ? label(m) : ""}
                </div>
              ))}
            </div>

            {clinics.map((clinic) => (
              <div key={clinic.id} className="relative border-s border-border">
                {slots.map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={!can("appointments.manage")}
                    style={{ height: SLOT_PX }}
                    onClick={() => setBooking({ date, time: label(m), clinicId: clinic.id })}
                    className="block w-full border-b border-border/60 hover:bg-primary/5 disabled:hover:bg-transparent"
                    aria-label={`${clinic.name} ${label(m)}`}
                  />
                ))}
                {data
                  .filter((a) => a.clinic_id === clinic.id)
                  .map((a) => {
                    const top = ((minutesOfDay(a.starts_at) - START_HOUR * 60) / SLOT_MINUTES) * SLOT_PX;
                    const height = Math.max(((minutesOfDay(a.ends_at) - minutesOfDay(a.starts_at)) / SLOT_MINUTES) * SLOT_PX - 3, 22);
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => setSelected(a)}
                        style={{ top, height }}
                        className={cx("absolute inset-x-1 overflow-hidden rounded-md border px-2 py-1 text-start text-xs", STATUS_STYLE[a.status])}
                      >
                        <span className="block truncate font-semibold">{a.patient.full_name}</span>
                        <span className="block truncate text-muted">
                          {formatTime(a.starts_at, locale)} · {a.doctor.name}
                        </span>
                      </button>
                    );
                  })}
              </div>
            ))}
          </div>
        )}
      </Card>

      <BookingDialog defaults={booking} onClose={() => setBooking(null)} />

      <Dialog open={!!selected} onClose={() => setSelected(null)} title={selected?.patient.full_name}>
        {selected && (
          <div className="flex flex-col gap-4 text-sm">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
              <dt className="text-muted">{t("appointments.date")}</dt>
              <dd>
                {formatTime(selected.starts_at, locale)} – {formatTime(selected.ends_at, locale)}
              </dd>
              <dt className="text-muted">{t("appointments.doctor")}</dt>
              <dd>{selected.doctor.name}</dd>
              <dt className="text-muted">{t("appointments.clinic")}</dt>
              <dd>{selected.clinic.name}</dd>
              <dt className="text-muted">{t("patients.phone")}</dt>
              <dd dir="ltr" className="text-start">
                {selected.patient.phone}
              </dd>
              <dt className="text-muted">{t("appointments.notes")}</dt>
              <dd>{selected.notes || "—"}</dd>
            </dl>
            <Badge className="self-start">{t(`appointments.status.${selected.status}`)}</Badge>
            <div className="flex flex-wrap justify-end gap-2">
              <Link href={`/patients/${selected.patient.id}`} className="inline-flex h-10 items-center rounded-lg border border-border px-4 hover:bg-surface-muted">
                {t("patients.title")}
              </Link>
              {selected.status === "booked" && can("appointments.manage") && (
                <>
                  <Button variant="ghost" onClick={() => update.mutate({ id: selected.id, body: { status: "no_show" } })}>
                    {t("appointments.noShow")}
                  </Button>
                  <Button variant="danger" onClick={() => update.mutate({ id: selected.id, body: { status: "cancelled" } })}>
                    {t("appointments.cancel")}
                  </Button>
                </>
              )}
              {selected.status === "booked" && can("visits.manage") && (
                <Button variant="accent" loading={update.isPending} onClick={() => update.mutate({ id: selected.id, path: "/check-in" })}>
                  {t("appointments.checkIn")}
                </Button>
              )}
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}
