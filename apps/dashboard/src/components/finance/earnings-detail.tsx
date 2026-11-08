"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HandCoins, Settings2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { formatDate, formatMoney, formatMonth, formatPercent, isoDate, toPiasters } from "@/lib/format";
import { fieldErrors } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { Compensation, EarningsReport, Procedure, Scheme } from "@/lib/types";
import { METHODS } from "../billing/money-dialogs";
import { Button, Card, cx, Dialog, EmptyState, Field, Input, PageHeader, Select, Spinner } from "../ui";
import { MonthPicker } from "./finance-tabs";

export function useDescribeScheme() {
  const t = useTranslations("earnings");
  const { locale } = useSession();
  return (c: Compensation | null) => {
    if (!c) return t("noScheme");
    const m = (n: number | null) => formatMoney(n ?? 0, locale);
    const text = {
      percentage: t("describe.percentage", { pct: formatPercent(c.percentage) }),
      salary: t("describe.salary", { salary: m(c.salary) }),
      salary_target: t("describe.salary_target", { salary: m(c.salary), bonus: formatPercent(c.bonus_percentage), target: m(c.target) }),
      per_piece: t("describe.per_piece"),
    }[c.scheme];
    return `${t(`schemes.${c.scheme}`)} — ${text}`;
  };
}

/** M-09: one doctor's month, case by case, with payouts. `manage` adds scheme and payout actions. */
export function EarningsDetail({ doctorId, month, onMonth, manage }: { doctorId: number; month: string; onMonth: (m: string) => void; manage: boolean }) {
  const t = useTranslations();
  const { can, locale } = useSession();
  const describe = useDescribeScheme();
  const [schemeOpen, setSchemeOpen] = useState(false);
  const [payoutOpen, setPayoutOpen] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ["earnings", doctorId, month],
    queryFn: () => apiFetch<EarningsReport>(`/earnings/${doctorId}?month=${month}`),
  });
  const showProfit = can("reports.profit");
  const m = (n: number | undefined) => formatMoney(n ?? 0, locale);

  if (isLoading || !data) return <Spinner />;
  const tt = data.totals;

  const tiles = [
    { label: t("earnings.net"), value: tt.net },
    ...(tt.per_case ? [{ label: t("earnings.perCase"), value: tt.per_case }] : []),
    ...(tt.salary ? [{ label: t("earnings.salary"), value: tt.salary }] : []),
    ...(tt.bonus ? [{ label: t("earnings.bonus"), value: tt.bonus }] : []),
    { label: t("earnings.paid"), value: tt.paid },
    ...(showProfit && tt.center_profit !== undefined ? [{ label: t("earnings.centerProfit"), value: tt.center_profit }] : []),
  ];

  return (
    <>
      <PageHeader
        title={`${data.doctor.name} · ${formatMonth(month, locale)}`}
        actions={
          <>
            <MonthPicker value={month} onChange={onMonth} />
            {manage && (
              <>
                <Button variant="secondary" onClick={() => setSchemeOpen(true)}>
                  <Settings2 className="size-4" />
                  {t("earnings.setScheme")}
                </Button>
                <Button onClick={() => setPayoutOpen(true)} disabled={tt.remaining <= 0}>
                  <HandCoins className="size-4" />
                  {t("earnings.payout")}
                </Button>
              </>
            )}
          </>
        }
      >
        <p className="mt-1 text-sm text-muted">
          {t("earnings.scheme")}: {describe(data.compensation)}
        </p>
      </PageHeader>

      {data.missing_rates.length > 0 && (
        <p role="alert" className="mb-4 flex items-center gap-2 rounded-lg bg-warning-soft px-4 py-2 text-sm text-warning">
          <TriangleAlert className="size-4" />
          {t("earnings.missingRates", { names: data.missing_rates.join("، ") })}
        </p>
      )}

      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-primary/40 bg-primary/5 p-4">
          <div className="text-xs text-muted">{t("earnings.remaining")}</div>
          <div className="mt-1 text-2xl font-bold tabular-nums">{m(tt.remaining)}</div>
          <div className="mt-1 text-xs text-muted">
            {t("earnings.earned")}: {m(tt.earned)}
          </div>
        </Card>
        {tiles.map((tile) => (
          <Card key={tile.label} className="p-4">
            <div className="text-xs text-muted">{tile.label}</div>
            <div className="mt-1 text-lg font-semibold tabular-nums">{m(tile.value)}</div>
          </Card>
        ))}
      </div>

      <Card className="mb-5 overflow-x-auto">
        <p className="border-b border-border px-4 py-2 text-xs text-muted">{t("earnings.formula")}</p>
        {data.rows.length === 0 ? (
          <EmptyState>{t("earnings.noCases")}</EmptyState>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                <th className="px-4 py-3 text-start font-medium">{t("billing.date")}</th>
                <th className="px-4 py-3 text-start font-medium">{t("billing.patient")}</th>
                <th className="px-4 py-3 text-start font-medium">{t("treatment.procedure")}</th>
                <th className="px-4 py-3 text-end font-medium">{t("earnings.revenue")}</th>
                <th className="px-4 py-3 text-end font-medium">{t("earnings.discounts")}</th>
                <th className="px-4 py-3 text-end font-medium">{t("earnings.lab")}</th>
                <th className="px-4 py-3 text-end font-medium">{t("earnings.net")}</th>
                <th className="px-4 py-3 text-end font-medium">{t("earnings.doctorShare")}</th>
                {showProfit && <th className="px-4 py-3 text-end font-medium">{t("earnings.centerShare")}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border tabular-nums">
              {data.rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap px-4 py-2.5 text-muted">{formatDate(r.performed_at, locale)}</td>
                  <td className="px-4 py-2.5">
                    <Link href={`/patients/${r.patient.id}`} className="hover:underline">
                      {r.patient.full_name}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5">
                    {locale === "ar" ? r.procedure.name_ar : r.procedure.name_en}
                    {r.tooth && <span className="text-xs text-muted"> ({r.tooth})</span>}
                  </td>
                  <td className="px-4 py-2.5 text-end">{m(r.price)}</td>
                  <td className="px-4 py-2.5 text-end text-muted">{r.discount ? m(r.discount) : "—"}</td>
                  <td className="px-4 py-2.5 text-end text-muted">{r.lab ? m(r.lab) : "—"}</td>
                  <td className="px-4 py-2.5 text-end font-medium">{m(r.net)}</td>
                  <td className="px-4 py-2.5 text-end font-semibold text-primary">{m(r.doctor_share)}</td>
                  {showProfit && <td className="px-4 py-2.5 text-end">{m(r.center_share)}</td>}
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-border font-semibold tabular-nums">
              <tr>
                <td className="px-4 py-3" colSpan={3}>
                  {t("earnings.cases")}: {tt.cases}
                </td>
                <td className="px-4 py-3 text-end">{m(tt.revenue)}</td>
                <td className="px-4 py-3 text-end">{m(tt.discounts)}</td>
                <td className="px-4 py-3 text-end">{m(tt.lab)}</td>
                <td className="px-4 py-3 text-end">{m(tt.net)}</td>
                <td className="px-4 py-3 text-end text-primary">{m(tt.per_case)}</td>
                {showProfit && <td className="px-4 py-3 text-end">{m(tt.net - tt.per_case)}</td>}
              </tr>
            </tfoot>
          </table>
        )}
      </Card>

      {data.payouts.length > 0 && (
        <Card className="p-4">
          <h2 className="mb-2 font-semibold">{t("earnings.payouts")}</h2>
          <ul className="divide-y divide-border text-sm">
            {data.payouts.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  {formatDate(p.created_at, locale)} · {t(`billing.methods.${p.method}`)} · {p.creator.name}
                  {p.notes && <span className="text-muted"> · {p.notes}</span>}
                </span>
                <span className="font-semibold tabular-nums">{m(p.amount)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {manage && (
        <>
          <Dialog open={schemeOpen} onClose={() => setSchemeOpen(false)} title={t("earnings.setScheme")} wide>
            {schemeOpen && <SchemeForm doctorId={doctorId} onDone={() => setSchemeOpen(false)} />}
          </Dialog>
          <Dialog open={payoutOpen} onClose={() => setPayoutOpen(false)} title={t("earnings.payout")}>
            {payoutOpen && <PayoutForm doctorId={doctorId} month={month} remaining={tt.remaining} onDone={() => setPayoutOpen(false)} />}
          </Dialog>
        </>
      )}
    </>
  );
}

function SchemeForm({ doctorId, onDone }: { doctorId: number; onDone: () => void }) {
  const t = useTranslations();
  const { locale } = useSession();
  const describe = useDescribeScheme();
  const queryClient = useQueryClient();
  const [scheme, setScheme] = useState<Scheme>("percentage");
  const [rates, setRates] = useState<Record<number, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { data: history = [] } = useQuery({ queryKey: ["compensations", doctorId], queryFn: () => apiFetch<Compensation[]>(`/doctors/${doctorId}/compensations`) });
  const { data: procedures = [] } = useQuery({ queryKey: ["procedures"], queryFn: () => apiFetch<Procedure[]>("/procedures"), enabled: scheme === "per_piece" });

  const save = useMutation({
    mutationFn: (body: object) => apiFetch(`/doctors/${doctorId}/compensations`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["earnings"] });
      queryClient.invalidateQueries({ queryKey: ["compensations", doctorId] });
      toast.success(t("common.saved"));
      onDone();
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const bp = (k: string) => (f.get(k) ? Math.round(Number(f.get(k)) * 100) : null);
    save.mutate({
      scheme,
      effective_from: f.get("effective_from"),
      percentage: scheme === "percentage" ? bp("percentage") : null,
      salary: scheme === "salary" || scheme === "salary_target" ? toPiasters(f.get("salary")) : null,
      target: scheme === "salary_target" ? toPiasters(f.get("target")) : null,
      bonus_percentage: scheme === "salary_target" ? bp("bonus_percentage") : null,
      rates:
        scheme === "per_piece"
          ? Object.entries(rates)
              .filter(([, v]) => v)
              .map(([id, v]) => ({ procedure_id: Number(id), amount: toPiasters(v) ?? 0 }))
          : undefined,
      notes: f.get("notes") || null,
    });
  }

  const firstOfMonth = `${isoDate().slice(0, 7)}-01`;

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field label={t("earnings.scheme")}>
        <Select value={scheme} onChange={(e) => setScheme(e.target.value as Scheme)}>
          {(["percentage", "salary_target", "salary", "per_piece"] as const).map((s) => (
            <option key={s} value={s}>
              {t(`earnings.schemes.${s}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("earnings.effectiveFrom")} error={errors.effective_from}>
        <Input name="effective_from" type="date" required defaultValue={firstOfMonth} dir="ltr" />
      </Field>
      {scheme === "percentage" && (
        <Field label={t("earnings.percentage")} error={errors.percentage}>
          <Input name="percentage" type="number" min={0.01} max={100} step={0.01} required dir="ltr" placeholder="20" />
        </Field>
      )}
      {(scheme === "salary" || scheme === "salary_target") && (
        <Field label={t("earnings.salaryLabel")} error={errors.salary}>
          <Input name="salary" inputMode="decimal" required dir="ltr" />
        </Field>
      )}
      {scheme === "salary_target" && (
        <>
          <Field label={t("earnings.target")} error={errors.target}>
            <Input name="target" inputMode="decimal" required dir="ltr" />
          </Field>
          <Field label={t("earnings.bonusPct")} error={errors.bonus_percentage}>
            <Input name="bonus_percentage" type="number" min={0.01} max={100} step={0.01} required dir="ltr" placeholder="10" />
          </Field>
        </>
      )}
      {scheme === "per_piece" && (
        <fieldset className="sm:col-span-2">
          <legend className="mb-2 text-sm font-medium">{t("earnings.rates")}</legend>
          <div className="grid max-h-64 gap-2 overflow-y-auto sm:grid-cols-2">
            {procedures.map((p) => (
              <label key={p.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate">{locale === "ar" ? p.name_ar : p.name_en}</span>
                <Input value={rates[p.id] ?? ""} onChange={(e) => setRates((r) => ({ ...r, [p.id]: e.target.value }))} inputMode="decimal" className="h-9 w-28" dir="ltr" />
              </label>
            ))}
          </div>
          {errors.rates && <p className="mt-1 text-xs text-danger">{errors.rates}</p>}
        </fieldset>
      )}
      <Field label={t("billing.notes")} className="sm:col-span-2">
        <Input name="notes" />
      </Field>
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" loading={save.isPending}>
          {t("common.save")}
        </Button>
      </div>
      {history.length > 0 && (
        <div className="border-t border-border pt-4 sm:col-span-2">
          <h3 className="mb-2 text-sm font-semibold">{t("earnings.history")}</h3>
          <ul className="space-y-1 text-sm">
            {history.map((c) => (
              <li key={c.id} className="flex flex-wrap justify-between gap-2">
                <span>{describe(c)}</span>
                <span className="text-muted">
                  {t("earnings.effectiveFrom")} {formatDate(c.effective_from, locale)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </form>
  );
}

function PayoutForm({ doctorId, month, remaining, onDone }: { doctorId: number; month: string; remaining: number; onDone: () => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: (body: object) => apiFetch(`/earnings/${doctorId}/payouts`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["earnings"] });
      toast.success(t("common.saved"));
      onDone();
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const amount = toPiasters(f.get("amount"));
        if (!amount) return setErrors({ amount: t("billing.amount") });
        save.mutate({ month, amount, method: f.get("method"), notes: f.get("notes") || null });
      }}
      className="grid gap-4 sm:grid-cols-2"
    >
      <Field label={t("billing.amount")} error={errors.amount}>
        <Input name="amount" inputMode="decimal" required autoFocus defaultValue={String(remaining / 100)} dir="ltr" className={cx("font-semibold tabular-nums")} />
      </Field>
      <Field label={t("billing.method")}>
        <Select name="method" defaultValue="cash">
          {METHODS.map((m) => (
            <option key={m} value={m}>
              {t(`billing.methods.${m}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("billing.notes")} className="sm:col-span-2">
        <Input name="notes" />
      </Field>
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" loading={save.isPending}>
          {t("earnings.payout")}
        </Button>
      </div>
    </form>
  );
}
