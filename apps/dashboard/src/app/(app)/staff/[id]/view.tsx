"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Download, FilePlus2 } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { MonthPicker } from "@/components/finance/finance-tabs";
import { Badge, Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Spinner, Textarea } from "@/components/ui";
import { apiFetch, apiHeaders } from "@/lib/api";
import { formatDate, formatMoney, formatPercent, isoDate, isoMonth, toPiasters } from "@/lib/format";
import { fieldErrors } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { ContractType, EmployeeContract, StaffDetail } from "@/lib/types";

const TYPES: ContractType[] = ["full_time", "part_time", "contractor", "trainee"];

/** M-14: one employee — file, contract history and performance for a month. */
export function StaffMemberView() {
  const t = useTranslations();
  const { id } = useParams<{ id: string }>();
  const { branch, locale } = useSession();
  const [month, setMonth] = useState(isoMonth());
  const [adding, setAdding] = useState(false);
  const [ending, setEnding] = useState<EmployeeContract | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ["staff", branch?.id, "member", id, month],
    queryFn: () => apiFetch<StaffDetail>(`/staff/${id}?month=${month}`),
  });

  if (isLoading || !data) return <Spinner />;
  const { tasks, work } = data.performance;

  return (
    <>
      <Link href="/staff" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
        <ChevronRight className="size-4 ltr:rotate-180" />
        {t("staff.back")}
      </Link>
      <PageHeader title={data.user.name} actions={<MonthPicker value={month} onChange={setMonth} />}>
        <p className="text-sm text-muted">
          {data.user.roles.map((r) => t(`roles.${r}`)).join("، ")}
          {data.user.phone && (
            <>
              {" · "}
              <span dir="ltr">{data.user.phone}</span>
            </>
          )}
        </p>
      </PageHeader>

      <section className="mb-6" aria-labelledby="perf">
        <h2 id="perf" className="mb-3 font-semibold">
          {t("staff.performance")}
        </h2>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label={t("staff.taskStats.completion_rate")} value={formatPercent(tasks.completion_rate)} strong tone={(tasks.completion_rate ?? 0) >= 8000 ? "success" : tasks.total ? "warning" : undefined} />
          <Stat label={t("staff.taskStats.on_time_rate")} value={formatPercent(tasks.on_time_rate)} />
          <Stat label={t("staff.taskStats.total")} value={tasks.total} />
          <Stat label={t("staff.taskStats.done_on_time")} value={tasks.done_on_time} />
          <Stat label={t("staff.taskStats.done_late")} value={tasks.done_late} />
          <Stat label={t("staff.taskStats.overdue")} value={tasks.overdue} tone={tasks.overdue ? "danger" : undefined} />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {(["patients_registered", "appointments_booked", "payments_count", "procedures_done"] as const).map((k) => (
            <Stat key={k} label={t(`staff.workStats.${k}`)} value={work[k]} />
          ))}
          <Stat label={t("staff.workStats.payments_total")} value={formatMoney(work.payments_total, locale)} />
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <ProfileCard data={data} />
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold">{t("staff.contracts")}</h2>
            <Button size="sm" onClick={() => setAdding(true)}>
              <FilePlus2 className="size-3.5" />
              {t("staff.newContract")}
            </Button>
          </div>
          {data.contracts.length === 0 ? (
            <EmptyState>{t("staff.noContract")}</EmptyState>
          ) : (
            <ul className="flex flex-col gap-3">
              {data.contracts.map((c) => (
                <li key={c.id} className="rounded-lg border border-border p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{t(`staff.types.${c.type}`)}</span>
                    <Badge tone={c.state === "active" ? "success" : c.state === "upcoming" ? "primary" : "neutral"}>{t(`staff.states.${c.state}`)}</Badge>
                    <span className="text-muted">
                      {formatDate(c.starts_on, locale)} ← {c.ends_on ? formatDate(c.ends_on, locale) : t("staff.openEnded")}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-4 text-muted">
                    {c.salary != null && (
                      <span>
                        {t("staff.salary")}: <strong className="text-foreground tabular-nums">{formatMoney(c.salary, locale)}</strong>
                      </span>
                    )}
                    {c.working_hours && <span>{c.working_hours}</span>}
                  </div>
                  {c.terms && <p className="mt-1 whitespace-pre-line text-muted">{c.terms}</p>}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {c.has_document && <DocumentLink contract={c} />}
                    {c.state !== "ended" && (
                      <Button size="sm" variant="ghost" onClick={() => setEnding(c)}>
                        {t("staff.end")}
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Dialog open={adding} onClose={() => setAdding(false)} title={t("staff.newContract")}>
        {adding && <ContractForm userId={data.user.id} onDone={() => setAdding(false)} />}
      </Dialog>
      <Dialog open={!!ending} onClose={() => setEnding(null)} title={t("staff.end")}>
        {ending && <EndContractForm contract={ending} onDone={() => setEnding(null)} />}
      </Dialog>
    </>
  );
}

function Stat({ label, value, strong, tone }: { label: string; value: string | number; strong?: boolean; tone?: "success" | "warning" | "danger" }) {
  const color = tone === "success" ? "text-success" : tone === "warning" ? "text-warning" : tone === "danger" ? "text-danger" : "";
  return (
    <Card className="p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className={`mt-1 font-semibold tabular-nums ${strong ? "text-2xl" : "text-lg"} ${color}`}>{value}</div>
    </Card>
  );
}

function ProfileCard({ data }: { data: StaffDetail }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const p = data.profile;
  const save = useMutation({
    mutationFn: (body: object) => apiFetch(`/staff/${data.user.id}/profile`, { method: "PUT", body: JSON.stringify(body) }),
    onSuccess: () => {
      setErrors({});
      queryClient.invalidateQueries({ queryKey: ["staff"] });
      toast.success(t("common.saved"));
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const v = (k: string) => (f.get(k) as string) || null;
    save.mutate({ job_title: v("job_title"), national_id: v("national_id"), birth_date: v("birth_date"), hired_on: v("hired_on"), address: v("address"), emergency_contact: v("emergency_contact"), notes: v("notes") });
  }

  return (
    <Card className="p-5">
      <h2 className="mb-4 font-semibold">{t("staff.profile")}</h2>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label={t("staff.jobTitle")}>
          <Input name="job_title" defaultValue={p?.job_title ?? ""} />
        </Field>
        <Field label={t("staff.nationalId")} error={errors.national_id}>
          <Input name="national_id" defaultValue={p?.national_id ?? ""} inputMode="numeric" maxLength={14} dir="ltr" />
        </Field>
        <Field label={t("staff.hiredOn")} error={errors.hired_on}>
          <Input name="hired_on" type="date" defaultValue={p?.hired_on ?? ""} dir="ltr" />
        </Field>
        <Field label={t("staff.birthDate")} error={errors.birth_date}>
          <Input name="birth_date" type="date" defaultValue={p?.birth_date ?? ""} max={isoDate()} dir="ltr" />
        </Field>
        <Field label={t("staff.address")} className="sm:col-span-2">
          <Input name="address" defaultValue={p?.address ?? ""} />
        </Field>
        <Field label={t("staff.emergency")} className="sm:col-span-2">
          <Input name="emergency_contact" defaultValue={p?.emergency_contact ?? ""} />
        </Field>
        <Field label={t("staff.notes")} className="sm:col-span-2">
          <Textarea name="notes" rows={2} defaultValue={p?.notes ?? ""} />
        </Field>
        <div className="flex justify-end sm:col-span-2">
          <Button type="submit" loading={save.isPending}>
            {t("common.save")}
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** A plain link would not carry the branch header, so download through fetch. */
function DocumentLink({ contract }: { contract: EmployeeContract }) {
  const t = useTranslations();
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true);
    try {
      const res = await fetch(`/api/contracts/${contract.id}/document`, { credentials: "include", headers: apiHeaders() });
      if (!res.ok) throw new Error(String(res.status));
      const url = URL.createObjectURL(await res.blob());
      Object.assign(document.createElement("a"), { href: url, download: contract.document_name ?? "contract" }).click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error(t("common.error"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button size="sm" variant="secondary" onClick={download} loading={busy}>
      <Download className="size-3.5" />
      {t("staff.download")}
    </Button>
  );
}

function ContractForm({ userId, onDone }: { userId: number; onDone: () => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: (body: FormData) => apiFetch(`/staff/${userId}/contracts`, { method: "POST", body }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["staff"] });
      toast.success(t("common.saved"));
      onDone();
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = new FormData();
    for (const k of ["type", "starts_on", "ends_on", "working_hours", "terms"]) {
      const v = f.get(k);
      if (v) body.append(k, v);
    }
    const salary = toPiasters(f.get("salary"));
    if (salary) body.append("salary", String(salary));
    const file = f.get("document");
    if (file instanceof File && file.size) body.append("document", file);
    save.mutate(body);
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <p className="text-xs text-muted sm:col-span-2">{t("staff.newContractHint")}</p>
      <Field label={t("staff.contractType")}>
        <Select name="type" defaultValue="full_time" autoFocus>
          {TYPES.map((x) => (
            <option key={x} value={x}>
              {t(`staff.types.${x}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("staff.salary")} error={errors.salary} hint={t("common.optional")}>
        <Input name="salary" inputMode="decimal" dir="ltr" className="tabular-nums" />
      </Field>
      <Field label={t("staff.startsOn")} error={errors.starts_on}>
        <Input name="starts_on" type="date" required defaultValue={isoDate()} dir="ltr" />
      </Field>
      <Field label={t("staff.endsOn")} error={errors.ends_on} hint={t("staff.openEnded")}>
        <Input name="ends_on" type="date" dir="ltr" />
      </Field>
      <Field label={t("staff.hours")} className="sm:col-span-2">
        <Input name="working_hours" maxLength={100} />
      </Field>
      <Field label={t("staff.terms")} className="sm:col-span-2">
        <Textarea name="terms" rows={3} maxLength={5000} />
      </Field>
      <Field label={t("staff.document")} error={errors.document} className="sm:col-span-2">
        <Input name="document" type="file" accept=".pdf,image/jpeg,image/png" />
      </Field>
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" loading={save.isPending}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}

function EndContractForm({ contract, onDone }: { contract: EmployeeContract; onDone: () => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string>();
  const save = useMutation({
    mutationFn: (ends_on: string) => apiFetch(`/contracts/${contract.id}`, { method: "PATCH", body: JSON.stringify({ ends_on }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["staff"] });
      onDone();
    },
    onError: (e) => setError(fieldErrors(e).ends_on ?? (e as Error).message),
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(String(new FormData(e.currentTarget).get("ends_on")));
      }}
      className="flex flex-col gap-4"
    >
      <Field label={t("staff.endOn")} error={error}>
        <Input name="ends_on" type="date" required min={contract.starts_on} defaultValue={isoDate()} dir="ltr" autoFocus />
      </Field>
      <div className="flex justify-end">
        <Button type="submit" variant="danger" loading={save.isPending}>
          {t("staff.end")}
        </Button>
      </div>
    </form>
  );
}
