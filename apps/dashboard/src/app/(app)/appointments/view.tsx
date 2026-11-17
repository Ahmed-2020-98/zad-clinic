"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, ChevronLeft, ChevronRight, GripVertical } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, type DragEvent, type FormEvent } from "react";
import { toast } from "sonner";
import { BookingDialog, type BookingDefaults } from "@/components/appointments/booking-dialog";
import { Badge, Button, Card, cx, Dialog, Field, Input, PageHeader, Select, Spinner, Tabs } from "@/components/ui";
import { apiFetch, ApiError } from "@/lib/api";
import { addDays, clinicMinutes, formatDate, formatTime, isoDate } from "@/lib/format";
import { useClinics } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { Appointment } from "@/lib/types";

const START_HOUR = 9;
const END_HOUR = 23;
const SLOT_MINUTES = 30;
const SLOT_PX = 44;
const DRAG_TYPE = "application/x-zad-appointment";

const STATUS_STYLE: Record<string, string> = {
  booked: "border-primary/40 bg-primary/10",
  attended: "border-success/40 bg-success-soft",
  cancelled: "border-border bg-surface-muted opacity-60 line-through",
  no_show: "border-danger/40 bg-danger-soft opacity-70",
};

type Mode = "day" | "week";
type Move = { date: string; minutes: number; clinicId: number };

const label = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const SLOTS = Array.from({ length: ((END_HOUR - START_HOUR) * 60) / SLOT_MINUTES }, (_, i) => START_HOUR * 60 + i * SLOT_MINUTES);
const durationOf = (a: Appointment) => clinicMinutes(a.ends_at) - clinicMinutes(a.starts_at);

/**
 * Side-by-side lanes for appointments that overlap in time: each gets the first free lane, and
 * every appointment in a group of overlapping ones is drawn at the group's width.
 */
function layoutLanes(items: Appointment[]) {
  const sorted = [...items].sort((a, b) => clinicMinutes(a.starts_at) - clinicMinutes(b.starts_at));
  const result = new Map<number, { lane: number; of: number }>();
  let group: Appointment[] = [];
  let laneEnds: number[] = [];
  let groupEnd = -1;
  const close = () => group.forEach((a) => (result.get(a.id)!.of = laneEnds.length));
  for (const a of sorted) {
    const start = clinicMinutes(a.starts_at);
    const end = clinicMinutes(a.ends_at);
    if (start >= groupEnd) {
      close();
      group = [];
      laneEnds = [];
    }
    let lane = laneEnds.findIndex((e) => e <= start);
    if (lane < 0) lane = laneEnds.push(end) - 1;
    else laneEnds[lane] = end;
    result.set(a.id, { lane, of: 1 });
    group.push(a);
    groupEnd = Math.max(groupEnd, end);
  }
  close();
  return result;
}

/** The clinic week starts on Saturday. */
function weekStart(day: string) {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 Sunday … 6 Saturday
  return addDays(day, -((weekday + 1) % 7));
}

/**
 * M-02 calendar. Day view: one column per clinic of the branch. Week view: one column per day,
 * each clinic in its own lane. A booked appointment moves by dragging it to a free slot, or from
 * its dialog on touch screens; the API refuses a move onto a taken clinic or doctor.
 */
export function AppointmentsView() {
  const t = useTranslations();
  const { can, locale, branch } = useSession();
  const clinics = useClinics();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<Mode>("day");
  const [date, setDate] = useState(isoDate());
  const [booking, setBooking] = useState<BookingDefaults | null>(null);
  const [selected, setSelected] = useState<Appointment | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const manage = can("appointments.manage");

  const from = mode === "week" ? weekStart(date) : date;
  const days = mode === "week" ? Array.from({ length: 7 }, (_, i) => addDays(from, i)) : [date];
  const to = days[days.length - 1];

  const { data = [], isLoading } = useQuery({
    queryKey: ["appointments", branch?.id, from, to],
    queryFn: () => apiFetch<Appointment[]>(`/appointments?from=${from}&to=${to}`),
    refetchInterval: 30_000,
  });

  const done = () => {
    queryClient.invalidateQueries({ queryKey: ["appointments"] });
    queryClient.invalidateQueries({ queryKey: ["visits"] });
  };
  const failed = (e: unknown) => toast.error(e instanceof ApiError ? e.message : t("common.error"));

  const update = useMutation({
    mutationFn: ({ id, path, body }: { id: number; path?: string; body?: object }) =>
      apiFetch(`/appointments/${id}${path ?? ""}`, { method: path ? "POST" : "PATCH", body: body ? JSON.stringify(body) : undefined }),
    onSuccess: () => {
      done();
      setSelected(null);
    },
    onError: failed,
  });

  const move = useMutation({
    mutationFn: ({ appointment, to: target }: { appointment: Appointment; to: Move }) =>
      apiFetch(`/appointments/${appointment.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          starts_at: `${target.date} ${label(target.minutes)}`,
          ends_at: `${target.date} ${label(target.minutes + durationOf(appointment))}`,
          clinic_id: target.clinicId,
        }),
      }),
    onSuccess: () => {
      done();
      setSelected(null);
      toast.success(t("appointments.moved"));
    },
    onError: failed,
  });

  const movable = (a: Appointment) => manage && a.status === "booked";
  const byId = (id: number) => data.find((a) => a.id === id);

  function drop(e: DragEvent, target: Move) {
    e.preventDefault();
    setDragging(null);
    const appointment = byId(Number(e.dataTransfer.getData(DRAG_TYPE)));
    if (!appointment) return;
    const same = isoDate(new Date(appointment.starts_at)) === target.date && clinicMinutes(appointment.starts_at) === target.minutes && appointment.clinic_id === target.clinicId;
    if (!same) move.mutate({ appointment, to: target });
  }

  const shift = (n: number) => setDate(addDays(date, n * (mode === "week" ? 7 : 1)));

  /**
   * One column of half-hour slots for a day. Day view passes the clinic (a drop moves the
   * appointment there); week view passes none (a drop keeps its clinic, only day and time change).
   */
  function column(day: string, clinic: { id: number; name: string } | null, key: string | number) {
    const items = data.filter((a) => isoDate(new Date(a.starts_at)) === day && (!clinic || a.clinic_id === clinic.id));
    const lanes = layoutLanes(items);

    return (
      <div key={key} className="relative border-s border-border">
        {SLOTS.map((m) => (
          <button
            key={m}
            type="button"
            disabled={!manage}
            style={{ height: SLOT_PX }}
            onClick={() => setBooking({ date: day, time: label(m), clinicId: clinic?.id })}
            onDragOver={(e) => dragging && e.preventDefault()}
            onDrop={(e) => {
              const appointment = dragging ? byId(dragging) : undefined;
              drop(e, { date: day, minutes: m, clinicId: clinic?.id ?? appointment?.clinic_id ?? 0 });
            }}
            className={cx("block w-full border-b border-border/60 hover:bg-primary/5 disabled:hover:bg-transparent", dragging && "hover:bg-accent/20")}
            aria-label={`${formatDate(day, locale)} ${clinic ? `${clinic.name} ` : ""}${label(m)}`}
          />
        ))}
        {items.map((a) => {
          const top = ((clinicMinutes(a.starts_at) - START_HOUR * 60) / SLOT_MINUTES) * SLOT_PX;
          const height = Math.max((durationOf(a) / SLOT_MINUTES) * SLOT_PX - 3, 22);
          const { lane, of } = lanes.get(a.id)!;
          const width = 100 / of;
          return (
            <button
              key={a.id}
              type="button"
              draggable={movable(a)}
              onDragStart={(e) => {
                e.dataTransfer.setData(DRAG_TYPE, String(a.id));
                e.dataTransfer.effectAllowed = "move";
                setDragging(a.id);
              }}
              onDragEnd={() => setDragging(null)}
              onClick={() => setSelected(a)}
              style={{ top, height, insetInlineStart: `calc(${lane * width}% + 2px)`, width: `calc(${width}% - 4px)` }}
              className={cx(
                "absolute overflow-hidden rounded-md border px-1.5 py-1 text-start text-xs",
                STATUS_STYLE[a.status],
                movable(a) && "cursor-grab active:cursor-grabbing",
                dragging === a.id && "opacity-40",
                dragging && dragging !== a.id && "pointer-events-none",
              )}
              title={`${a.patient.full_name} · ${formatTime(a.starts_at, locale)} · ${a.doctor.name} · ${a.clinic.name}`}
            >
              <span className="flex items-center gap-0.5 font-semibold">
                {movable(a) && <GripVertical className="size-3 shrink-0 text-muted" aria-hidden />}
                <span className="truncate">{a.patient.full_name}</span>
              </span>
              <span className="block truncate text-muted">
                {formatTime(a.starts_at, locale)} · {clinic ? a.doctor.name : a.clinic.name}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  const heads = mode === "day" ? clinics.map((c) => ({ key: c.id, label: c.name, today: false })) : days.map((d) => ({ key: d, label: formatDate(d, locale), today: d === isoDate() }));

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
            {manage && (
              <Button onClick={() => setBooking({ date })}>
                <CalendarPlus className="size-4" />
                {t("appointments.new")}
              </Button>
            )}
          </>
        }
      />

      <div className="flex flex-wrap items-end justify-between gap-2">
        <Tabs<Mode> value={mode} onChange={setMode} tabs={[{ id: "day", label: t("appointments.day") }, { id: "week", label: t("appointments.week") }]} />
        {manage && <p className="mb-4 text-xs text-muted">{t("appointments.dragHint")}</p>}
      </div>

      <Card className="overflow-x-auto">
        {isLoading ? (
          <Spinner />
        ) : (
          <div className={cx("grid", mode === "week" ? "min-w-[980px]" : "min-w-[640px]")} style={{ gridTemplateColumns: `4rem repeat(${heads.length}, minmax(9rem, 1fr))` }}>
            <div className="sticky top-0 border-b border-border bg-surface" />
            {heads.map((h) => (
              <div key={h.key} className={cx("sticky top-0 z-10 border-b border-s border-border bg-surface px-3 py-2 text-center text-sm font-semibold", h.today && "text-primary")}>
                {mode === "week" ? (
                  <button type="button" className="hover:underline" onClick={() => (setDate(String(h.key)), setMode("day"))}>
                    {h.label}
                  </button>
                ) : (
                  h.label
                )}
              </div>
            ))}

            <div className="relative">
              {SLOTS.map((m) => (
                <div key={m} style={{ height: SLOT_PX }} className="border-b border-border/60 px-2 pt-1 text-[11px] text-muted" dir="ltr">
                  {m % 60 === 0 ? label(m) : ""}
                </div>
              ))}
            </div>

            {mode === "day" ? clinics.map((clinic) => column(date, clinic, clinic.id)) : days.map((d) => column(d, null, d))}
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
                {formatDate(isoDate(new Date(selected.starts_at)), locale)} · {formatTime(selected.starts_at, locale)} – {formatTime(selected.ends_at, locale)}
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

            {movable(selected) && <MoveForm appointment={selected} clinics={clinics} pending={move.isPending} onMove={(target) => move.mutate({ appointment: selected, to: target })} />}

            <div className="flex flex-wrap justify-end gap-2">
              <Link href={`/patients/${selected.patient.id}`} className="inline-flex h-10 items-center rounded-lg border border-border px-4 hover:bg-surface-muted">
                {t("patients.title")}
              </Link>
              {selected.status === "booked" && manage && (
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

/** Moving without dragging (touch screens, keyboard): pick the new day, time and clinic. */
function MoveForm({ appointment, clinics, pending, onMove }: { appointment: Appointment; clinics: { id: number; name: string }[]; pending: boolean; onMove: (to: Move) => void }) {
  const t = useTranslations("appointments");
  const tc = useTranslations("common");
  const [open, setOpen] = useState(false);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const [h, m] = String(f.get("time")).split(":").map(Number);
    onMove({ date: String(f.get("date")), minutes: h * 60 + m, clinicId: Number(f.get("clinic")) });
  }

  if (!open) {
    return (
      <Button variant="secondary" className="self-start" onClick={() => setOpen(true)}>
        {t("move")}
      </Button>
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-3">
      <Field label={t("date")}>
        <Input name="date" type="date" required defaultValue={isoDate(new Date(appointment.starts_at))} dir="ltr" />
      </Field>
      <Field label={t("from")}>
        <Input name="time" type="time" required step={300} defaultValue={label(clinicMinutes(appointment.starts_at))} dir="ltr" />
      </Field>
      <Field label={t("clinic")}>
        <Select name="clinic" defaultValue={appointment.clinic_id}>
          {clinics.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>
      <div className="flex justify-end gap-2 sm:col-span-3">
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          {tc("cancel")}
        </Button>
        <Button type="submit" loading={pending}>
          {t("move")}
        </Button>
      </div>
    </form>
  );
}
