"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, CalendarPlus, CircleCheck, Phone, PhoneCall, Send, Wallet } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { BookingDialog, type BookingDefaults } from "@/components/appointments/booking-dialog";
import { Badge, Button, Card, Dialog, Field, PageHeader, Select, Spinner, Textarea } from "@/components/ui";
import { apiFetch, ApiError } from "@/lib/api";
import { formatDate, formatMoney, isoDate } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { FollowUpCall, FollowUpKind, FollowUpList } from "@/lib/types";

type Alert = FollowUpList["ortho"][number] | FollowUpList["implant"][number] | FollowUpList["installments"][number];

export function useFollowUps() {
  const { branch } = useSession();
  return useQuery({ queryKey: ["follow-ups", branch?.id], queryFn: () => apiFetch<FollowUpList>("/follow-ups"), refetchInterval: 120_000 });
}

/** Spec critical path 4: every case that may leak, until it is booked or collected. */
export function FollowUpsView() {
  const t = useTranslations("followUps");
  const { locale } = useSession();
  const { data, isLoading } = useFollowUps();
  const queryClient = useQueryClient();
  const [calling, setCalling] = useState<Alert | null>(null);
  const [booking, setBooking] = useState<BookingDefaults | null>(null);

  return (
    <>
      <PageHeader title={t("title")}>
        <p className="max-w-2xl text-sm text-muted">{t("intro")}</p>
      </PageHeader>

      {isLoading || !data ? (
        <Spinner />
      ) : data.total === 0 ? (
        <Card className="flex flex-col items-center gap-2 p-12 text-center">
          <CircleCheck className="size-10 text-success" aria-hidden />
          <p className="font-medium">{t("allClear")}</p>
        </Card>
      ) : (
        <div className="flex flex-col gap-6">
          <Section title={t("ortho")} count={data.ortho.length}>
            {data.ortho.map((a) => (
              <AlertRow key={`o${a.subject_id}`} alert={a} onCall={setCalling} onBook={setBooking} metric={<Days days={a.days_since_contact} />} detail={t("lastContact", { date: formatDate(a.last_contact_on, locale) })} />
            ))}
          </Section>
          <Section title={t("implant")} count={data.implant.length}>
            {data.implant.map((a) => (
              <AlertRow key={`i${a.patient_id}`} alert={a} onCall={setCalling} onBook={setBooking} metric={<Days days={a.days_since_contact} />} detail={a.open_items.join("، ")} />
            ))}
          </Section>
          <Section title={t("installments")} count={data.installments.length}>
            {data.installments.map((a) => (
              <InstallmentRow key={`p${a.subject_id}`} alert={a} onCall={setCalling} />
            ))}
          </Section>
        </div>
      )}

      <Dialog open={!!calling} onClose={() => setCalling(null)} title={t("call")}>
        {calling && <CallForm alert={calling} onDone={() => setCalling(null)} />}
      </Dialog>
      <BookingDialog
        defaults={booking}
        onClose={() => {
          setBooking(null);
          queryClient.invalidateQueries({ queryKey: ["follow-ups"] });
        }}
      />
    </>
  );
}

function Section({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  const t = useTranslations("followUps");
  return (
    <Card>
      <h2 className="flex items-center gap-2 border-b border-border px-4 py-3 font-semibold">
        {title}
        <Badge tone={count ? "danger" : "success"}>{count}</Badge>
      </h2>
      {count === 0 ? <p className="px-4 py-6 text-center text-sm text-muted">{t("none")}</p> : <ul className="divide-y divide-border">{children}</ul>}
    </Card>
  );
}

function Days({ days }: { days: number }) {
  const t = useTranslations("followUps");
  return <span className={days >= 60 ? "text-danger" : "text-warning"}>{t("daysSince", { days })}</span>;
}

function PatientCell({ alert }: { alert: Alert }) {
  const t = useTranslations("followUps");
  const { locale } = useSession();
  return (
    <div className="min-w-48 flex-1">
      <Link href={`/patients/${alert.patient.id}`} className="font-medium hover:underline">
        {alert.patient.full_name}
      </Link>
      <div className="flex flex-wrap items-center gap-x-3 text-xs text-muted">
        <span>{alert.patient.file_number}</span>
        <a href={`tel:${alert.patient.phone}`} className="inline-flex items-center gap-1 hover:text-foreground" dir="ltr">
          <Phone className="size-3" aria-hidden />
          {alert.patient.phone}
        </a>
      </div>
      {alert.last_call && (
        <p className="mt-1 text-xs text-muted">
          {t("lastCall", { outcome: t(`outcomes.${alert.last_call.outcome}`), name: alert.last_call.creator.name, date: formatDate(alert.last_call.created_at, locale) })}
          {alert.last_call.note && ` — ${alert.last_call.note}`}
        </p>
      )}
    </div>
  );
}

function AlertRow({ alert, metric, detail, onCall, onBook }: { alert: Alert; metric: ReactNode; detail: string; onCall: (a: Alert) => void; onBook: (d: BookingDefaults) => void }) {
  const t = useTranslations("followUps");
  const { can } = useSession();
  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
      <PatientCell alert={alert} />
      <div className="w-56 text-sm">
        <div className="font-semibold tabular-nums">{metric}</div>
        <div className="truncate text-xs text-muted" title={detail}>
          {detail}
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {can("appointments.manage") && (
          <Button onClick={() => onBook({ date: isoDate(), patient: alert.patient })} size="sm">
            <CalendarPlus className="size-3.5" />
            {t("book")}
          </Button>
        )}
        <RemindButton alert={alert} />
        <Button variant="ghost" onClick={() => onCall(alert)} size="sm">
          <PhoneCall className="size-3.5" />
          {t("call")}
        </Button>
      </div>
    </li>
  );
}

function InstallmentRow({ alert, onCall }: { alert: FollowUpList["installments"][number]; onCall: (a: Alert) => void }) {
  const t = useTranslations("followUps");
  const { locale } = useSession();
  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
      <PatientCell alert={alert} />
      <div className="w-56 text-sm">
        <div className="whitespace-nowrap font-semibold tabular-nums text-danger">{formatMoney(alert.overdue_amount, locale)}</div>
        <div className="text-xs text-muted">{t("overdue", { count: alert.overdue_count, days: alert.days_overdue })}</div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Link href={`/patients/${alert.patient.id}?tab=account`} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90">
          <Wallet className="size-3.5" aria-hidden />
          {t("collect")}
        </Link>
        <RemindButton alert={alert} />
        <Button variant="ghost" onClick={() => onCall(alert)} size="sm">
          <PhoneCall className="size-3.5" />
          {t("call")}
        </Button>
      </div>
    </li>
  );
}

function RemindButton({ alert }: { alert: Alert }) {
  const t = useTranslations();
  const { can } = useSession();
  const queryClient = useQueryClient();
  const [sent, setSent] = useState(false);
  const remind = useMutation({
    mutationFn: () => apiFetch("/follow-ups/remind", { method: "POST", body: JSON.stringify({ patient_id: alert.patient_id, kind: alert.kind }) }),
    onSuccess: () => {
      setSent(true);
      queryClient.invalidateQueries({ queryKey: ["messages"] });
      toast.success(t("followUps.reminded"));
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t("common.error")),
  });
  if (!can("messages.send")) return null;
  return (
    <Button variant="secondary" onClick={() => remind.mutate()} loading={remind.isPending} disabled={sent} size="sm">
      {sent ? <BellRing className="size-3.5" /> : <Send className="size-3.5 rtl:-scale-x-100" />}
      {sent ? t("followUps.reminded") : t("followUps.remind")}
    </Button>
  );
}

function CallForm({ alert, onDone }: { alert: Alert; onDone: () => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const outcomes: FollowUpCall["outcome"][] = alert.kind === "installment" ? ["no_answer", "will_pay", "declined", "other"] : ["no_answer", "will_book", "declined", "other"];
  const save = useMutation({
    mutationFn: (body: { outcome: string; note: string | null }) =>
      apiFetch("/follow-ups/calls", { method: "POST", body: JSON.stringify({ ...body, patient_id: alert.patient_id, kind: alert.kind satisfies FollowUpKind }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["follow-ups"] });
      toast.success(t("common.saved"));
      onDone();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t("common.error")),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    save.mutate({ outcome: String(f.get("outcome")), note: (f.get("note") as string) || null });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <p className="text-sm">
        <strong>{alert.patient.full_name}</strong>{" "}
        <a href={`tel:${alert.patient.phone}`} className="text-primary hover:underline" dir="ltr">
          {alert.patient.phone}
        </a>
      </p>
      <Field label={t("followUps.outcome")}>
        <Select name="outcome" defaultValue="no_answer" autoFocus>
          {outcomes.map((o) => (
            <option key={o} value={o}>
              {t(`followUps.outcomes.${o}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("followUps.note")} hint={t("common.optional")}>
        <Textarea name="note" rows={2} maxLength={500} />
      </Field>
      <div className="flex justify-end">
        <Button type="submit" loading={save.isPending}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}
