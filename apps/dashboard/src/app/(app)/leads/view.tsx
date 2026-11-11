"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, Inbox, Phone, Plus, Search, UserCheck } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useDeferredValue, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { BookingDialog, type BookingDefaults } from "@/components/appointments/booking-dialog";
import { Badge, Button, Card, cx, Dialog, EmptyState, Field, Input, PageHeader, Select, Spinner, Tabs, Textarea } from "@/components/ui";
import { apiFetch, ApiError } from "@/lib/api";
import { addDays, formatDate, formatPercent, isoDate } from "@/lib/format";
import { fieldErrors } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { CrmLead, LeadPage, LeadReport, LeadSource, LeadStatus } from "@/lib/types";

const STATUSES: LeadStatus[] = ["new", "contacted", "booked", "lost"];
const SOURCES: LeadSource[] = ["website", "phone", "whatsapp", "facebook", "instagram", "tiktok", "google", "friend", "walk_in", "other"];
const STATUS_TONE = { new: "accent", contacted: "primary", booked: "success", lost: "neutral" } as const;

/** M-15: every possible patient from first contact to a booking, and which source works best. */
export function LeadsView() {
  const t = useTranslations("crm");
  const { can } = useSession();
  const [view, setView] = useState<"list" | "report">("list");
  const [adding, setAdding] = useState(false);

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          can("leads.manage") && (
            <Button onClick={() => setAdding(true)}>
              <Plus className="size-4" />
              {t("new")}
            </Button>
          )
        }
      >
        <p className="max-w-2xl text-sm text-muted">{t("intro")}</p>
      </PageHeader>
      <Tabs
        value={view}
        onChange={setView}
        tabs={[
          { id: "list", label: t("list") },
          { id: "report", label: t("report") },
        ]}
      />
      {view === "list" ? <LeadList /> : <SourcesReport />}
      <Dialog open={adding} onClose={() => setAdding(false)} title={t("new")}>
        {adding && <LeadForm onDone={() => setAdding(false)} />}
      </Dialog>
    </>
  );
}

function LeadList() {
  const t = useTranslations();
  const { can, locale, branch } = useSession();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<LeadStatus | "all">("all");
  const [source, setSource] = useState("");
  const [q, setQ] = useState("");
  const [converting, setConverting] = useState<CrmLead | null>(null);
  const [losing, setLosing] = useState<CrmLead | null>(null);
  const [booking, setBooking] = useState<BookingDefaults | null>(null);
  const search = useDeferredValue(q.trim());
  const params = new URLSearchParams({ ...(status !== "all" ? { status } : {}), ...(source ? { source } : {}), ...(search.length >= 2 ? { q: search } : {}) });

  const { data, isLoading } = useQuery({
    queryKey: ["leads", branch?.id, params.toString()],
    queryFn: () => apiFetch<LeadPage>(`/leads?${params}`),
    placeholderData: (p) => p,
    refetchInterval: 60_000,
  });
  const update = useMutation({
    mutationFn: ({ id, ...body }: { id: number; status: LeadStatus }) => apiFetch(`/leads/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["leads"] }),
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t("common.error")),
  });
  const counts = data?.counts ?? {};
  const all = Object.values(counts).reduce((a, b) => a + (b ?? 0), 0);

  return (
    <>
      <Tabs<LeadStatus | "all">
        value={status}
        onChange={setStatus}
        tabs={[{ id: "all", label: `${t("common.all")} (${all})` }, ...STATUSES.map((s) => ({ id: s, label: `${t(`leads.status.${s}`)} (${counts[s] ?? 0})` }))]}
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <label className="relative min-w-56 flex-1">
          <span className="sr-only">{t("crm.search")}</span>
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("crm.search")} className="ps-9" />
        </label>
        <Select value={source} onChange={(e) => setSource(e.target.value)} className="w-auto" aria-label={t("leads.source")}>
          <option value="">{t("crm.allSources")}</option>
          {SOURCES.map((s) => (
            <option key={s} value={s}>
              {t(`crm.sources.${s}`)}
            </option>
          ))}
        </Select>
      </div>

      <Card>
        {isLoading || !data ? (
          <Spinner />
        ) : data.data.length === 0 ? (
          <EmptyState icon={<Inbox className="size-8" />}>{t("common.empty")}</EmptyState>
        ) : (
          <ul className="divide-y divide-border">
            {data.data.map((lead) => (
              <li key={lead.id} className={cx("flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3", lead.status === "lost" && "opacity-60")}>
                <div className="min-w-52 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{lead.name}</span>
                    <Badge tone={STATUS_TONE[lead.status]}>{t(`leads.status.${lead.status}`)}</Badge>
                    <Badge>{t(`crm.sources.${lead.source}`)}</Badge>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-muted">
                    <a href={`tel:${lead.phone}`} className="inline-flex items-center gap-1 hover:text-foreground" dir="ltr">
                      <Phone className="size-3" aria-hidden />
                      {lead.phone}
                    </a>
                    <span>{formatDate(lead.created_at, locale)}</span>
                    {lead.creator && <span>{t("crm.addedBy", { name: lead.creator.name })}</span>}
                  </div>
                  {(lead.service || lead.message || lead.notes || lead.preferred_date) && (
                    <p className="mt-1 text-sm">
                      {[lead.service, lead.preferred_date && `${t("leads.preferredDate")}: ${formatDate(lead.preferred_date, locale)}`, lead.message, lead.notes].filter(Boolean).join(" · ")}
                    </p>
                  )}
                  {lead.lost_reason && <p className="mt-1 text-xs text-danger">{lead.lost_reason}</p>}
                  {lead.patient && (
                    <Link href={`/patients/${lead.patient.id}`} className="mt-1 inline-flex items-center gap-1 text-xs text-primary hover:underline">
                      <UserCheck className="size-3" aria-hidden />
                      {t("crm.patientFile")}: {lead.patient.full_name} ({lead.patient.file_number})
                    </Link>
                  )}
                </div>

                {can("leads.manage") && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {lead.patient ? (
                      lead.status !== "booked" &&
                      can("appointments.manage") && (
                        <Button size="sm" onClick={() => setBooking({ date: isoDate(), patient: lead.patient! })}>
                          <CalendarPlus className="size-3.5" />
                          {t("crm.bookNow")}
                        </Button>
                      )
                    ) : (
                      lead.status !== "lost" && (
                        <Button size="sm" onClick={() => setConverting(lead)}>
                          <UserCheck className="size-3.5" />
                          {t("crm.convert")}
                        </Button>
                      )
                    )}
                    <Select
                      value={lead.status}
                      onChange={(e) => {
                        const next = e.target.value as LeadStatus;
                        if (next === "lost") setLosing(lead);
                        else update.mutate({ id: lead.id, status: next });
                      }}
                      className="h-8 w-32"
                      aria-label={`${t("crm.status")}: ${lead.name}`}
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {t(`leads.status.${s}`)}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Dialog open={!!converting} onClose={() => setConverting(null)} title={t("crm.convert")}>
        {converting && (
          <ConvertForm
            lead={converting}
            onDone={(patient) => {
              setConverting(null);
              if (patient && can("appointments.manage")) setBooking({ date: isoDate(), patient });
            }}
          />
        )}
      </Dialog>
      <Dialog open={!!losing} onClose={() => setLosing(null)} title={t("crm.lostTitle")}>
        {losing && <LostForm lead={losing} onDone={() => setLosing(null)} />}
      </Dialog>
      <BookingDialog
        defaults={booking}
        onClose={() => {
          setBooking(null);
          queryClient.invalidateQueries({ queryKey: ["leads"] });
        }}
      />
    </>
  );
}

type PatientRef = NonNullable<CrmLead["patient"]>;

function ConvertForm({ lead, onDone }: { lead: CrmLead; onDone: (patient: PatientRef | null) => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: (body: object) => apiFetch<{ patient: PatientRef; existing: boolean }>(`/leads/${lead.id}/convert`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["leads"] });
      queryClient.invalidateQueries({ queryKey: ["patients"] });
      toast.success(res.existing ? t("crm.linked") : t("crm.converted"));
      onDone(res.patient);
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        save.mutate({ full_name: f.get("full_name"), phone: f.get("phone") });
      }}
      className="flex flex-col gap-4"
    >
      <p className="text-sm text-muted">{t("crm.convertHint")}</p>
      <Field label={t("crm.fullName")} error={errors.full_name}>
        <Input name="full_name" required defaultValue={lead.name} autoFocus />
      </Field>
      <Field label={t("leads.phone")} error={errors.phone}>
        <Input name="phone" required defaultValue={lead.phone} inputMode="tel" dir="ltr" />
      </Field>
      <div className="flex justify-end">
        <Button type="submit" loading={save.isPending}>
          <UserCheck className="size-4" />
          {t("crm.convert")}
        </Button>
      </div>
    </form>
  );
}

function LostForm({ lead, onDone }: { lead: CrmLead; onDone: () => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string>();
  const save = useMutation({
    mutationFn: (lost_reason: string) => apiFetch(`/leads/${lead.id}`, { method: "PATCH", body: JSON.stringify({ status: "lost", lost_reason }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["leads"] });
      onDone();
    },
    onError: (e) => setError(fieldErrors(e).lost_reason ?? (e as Error).message),
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(String(new FormData(e.currentTarget).get("lost_reason")));
      }}
      className="flex flex-col gap-4"
    >
      <p className="text-sm font-medium">{lead.name}</p>
      <Field label={t("crm.lostReason")} error={error}>
        <Input name="lost_reason" required maxLength={255} autoFocus />
      </Field>
      <div className="flex justify-end">
        <Button type="submit" loading={save.isPending}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}

function LeadForm({ onDone }: { onDone: () => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: (body: object) => apiFetch("/leads", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["leads"] });
      toast.success(t("common.saved"));
      onDone();
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const v = (k: string) => (f.get(k) as string)?.trim() || null;
    save.mutate({ name: v("name"), phone: v("phone"), source: f.get("source"), service: v("service"), preferred_date: v("preferred_date"), notes: v("notes") });
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field label={t("leads.name")} error={errors.name}>
        <Input name="name" required autoFocus />
      </Field>
      <Field label={t("leads.phone")} error={errors.phone}>
        <Input name="phone" required inputMode="tel" dir="ltr" />
      </Field>
      <Field label={t("leads.source")} error={errors.source}>
        <Select name="source" defaultValue="phone">
          {SOURCES.filter((s) => s !== "website").map((s) => (
            <option key={s} value={s}>
              {t(`crm.sources.${s}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("leads.service")} hint={t("common.optional")}>
        <Input name="service" />
      </Field>
      <Field label={t("leads.preferredDate")} error={errors.preferred_date} hint={t("common.optional")}>
        <Input name="preferred_date" type="date" min={isoDate()} dir="ltr" />
      </Field>
      <Field label={t("crm.notes")} className="sm:col-span-2">
        <Textarea name="notes" rows={2} maxLength={2000} />
      </Field>
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" loading={save.isPending}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}

function SourcesReport() {
  const t = useTranslations();
  const { branch } = useSession();
  const [from, setFrom] = useState(addDays(isoDate(), -30));
  const [to, setTo] = useState(isoDate());
  const { data, isLoading } = useQuery({
    queryKey: ["leads", "report", branch?.id, from, to],
    queryFn: () => apiFetch<LeadReport>(`/leads/report?from=${from}&to=${to}`),
  });
  const top = Math.max(1, ...(data?.leads.map((r) => r.total) ?? [1]));
  const topPatients = Math.max(1, ...(data?.patients.map((r) => r.count) ?? [1]));
  const sourceLabel = (s: string) => (t.has(`crm.sources.${s}`) ? t(`crm.sources.${s}`) : t.has(`patients.sources.${s}`) ? t(`patients.sources.${s}`) : t("crm.unknown"));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end gap-3">
        <Field label={t("crm.from")}>
          <Input type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} dir="ltr" className="w-44" />
        </Field>
        <Field label={t("crm.to")}>
          <Input type="date" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} dir="ltr" className="w-44" />
        </Field>
      </div>
      {isLoading || !data ? (
        <Spinner />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {(["leads", "booked", "patients"] as const).map((k) => (
              <Card key={k} className="p-4">
                <div className="text-xs text-muted">{t(`crm.totals.${k}`)}</div>
                <div className="mt-1 text-2xl font-bold tabular-nums">{data.totals[k]}</div>
              </Card>
            ))}
          </div>
          <div className="grid gap-5 xl:grid-cols-2">
            <Card className="p-5">
              <h2 className="mb-4 font-semibold">{t("crm.reportLeads")}</h2>
              {data.leads.length === 0 ? (
                <EmptyState>{t("common.empty")}</EmptyState>
              ) : (
                <ul className="flex flex-col gap-3">
                  {data.leads.map((r) => (
                    <li key={r.source} className="text-sm">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="font-medium">{sourceLabel(r.source)}</span>
                        <span className="text-xs text-muted tabular-nums">
                          {r.booked}/{r.total} · {t("crm.conversion")} {formatPercent(r.conversion)}
                        </span>
                      </div>
                      {/* Bar: booked share in green inside the source's total. */}
                      <div className="h-3 overflow-hidden rounded-full bg-surface-muted" style={{ width: `${Math.max(8, (r.total / top) * 100)}%` }}>
                        <div className="h-full rounded-full bg-success" style={{ width: `${(r.booked / r.total) * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card className="p-5">
              <h2 className="mb-4 font-semibold">{t("crm.reportPatients")}</h2>
              {data.patients.length === 0 ? (
                <EmptyState>{t("common.empty")}</EmptyState>
              ) : (
                <ul className="flex flex-col gap-3">
                  {data.patients.map((r) => (
                    <li key={r.source} className="text-sm">
                      <div className="mb-1 flex items-center justify-between">
                        <span className="font-medium">{sourceLabel(r.source)}</span>
                        <span className="tabular-nums text-muted">{r.count}</span>
                      </div>
                      <div className="h-3 overflow-hidden rounded-full bg-surface-muted">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${(r.count / topPatients) * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
