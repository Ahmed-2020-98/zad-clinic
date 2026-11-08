"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { apiFetch, ApiError } from "@/lib/api";
import { formatDate, formatMoney, isoDate, toPiasters } from "@/lib/format";
import { fieldErrors } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { Account, Installment, InstallmentPlan, TreatmentItem } from "@/lib/types";
import { Badge, Button, Card, cx, Dialog, Field, Input, Select } from "../ui";
import { METHODS } from "./money-dialogs";

const STATUS_TONE = { active: "primary", completed: "success", cancelled: "neutral" } as const;

/** M-08 on the patient's account tab. */
export function InstallmentPlans({ patientId }: { patientId: number }) {
  const t = useTranslations();
  const { can, locale } = useSession();
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [collecting, setCollecting] = useState<Installment | null>(null);
  const { data: plans = [] } = useQuery({ queryKey: ["installment-plans", patientId], queryFn: () => apiFetch<InstallmentPlan[]>(`/patients/${patientId}/installment-plans`) });

  const cancel = useMutation({
    mutationFn: (id: number) => apiFetch(`/installment-plans/${id}/cancel`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["installment-plans", patientId] }),
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t("common.error")),
  });

  if (!plans.length && !can("installments.manage")) return null;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">{t("installments.plans")}</h2>
        {can("installments.manage") && (
          <Button size="sm" variant="secondary" onClick={() => setCreating(true)}>
            <Plus className="size-4" />
            {t("installments.new")}
          </Button>
        )}
      </div>
      {plans.map((plan) => (
        <Card key={plan.id} className="p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">#{plan.id}</span>
              <Badge tone={STATUS_TONE[plan.status]}>{t(`installments.status.${plan.status}`)}</Badge>
              <span className="text-sm text-muted">
                {plan.items.map((i) => `${locale === "ar" ? i.procedure.name_ar : i.procedure.name_en}${i.tooth ? ` (${i.tooth})` : ""}`).join("، ")}
              </span>
            </div>
            <div className="flex items-center gap-3 text-sm">
              <span>
                {t("installments.total")}: <strong className="tabular-nums">{formatMoney(plan.total, locale)}</strong>
              </span>
              {plan.status === "active" && can("installments.manage") && (
                <Button size="sm" variant="ghost" className="text-danger" onClick={() => window.confirm(t("installments.cancelConfirm")) && cancel.mutate(plan.id)}>
                  {t("installments.cancel")}
                </Button>
              )}
            </div>
          </div>
          <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {plan.installments.map((inst) => (
              <li
                key={inst.id}
                className={cx(
                  "flex flex-col gap-1 rounded-lg border p-3 text-sm",
                  inst.paid_at ? "border-success/40 bg-success-soft" : inst.overdue ? "border-danger/40 bg-danger-soft" : "border-border",
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium">{t("installments.number", { n: inst.number })}</span>
                  {inst.paid_at ? <Badge tone="success">{t("installments.paid")}</Badge> : inst.overdue ? <Badge tone="danger">{t("installments.overdueBadge")}</Badge> : null}
                </div>
                <span className="font-semibold tabular-nums">{formatMoney(inst.amount, locale)}</span>
                <span className="text-xs text-muted">
                  {t("installments.due")}: {formatDate(inst.due_on, locale)}
                </span>
                {!inst.paid_at && plan.status === "active" && can("billing.collect") && (
                  <Button size="sm" className="mt-1" onClick={() => setCollecting(inst)}>
                    {t("installments.collect")}
                  </Button>
                )}
              </li>
            ))}
          </ol>
        </Card>
      ))}

      <Dialog open={creating} onClose={() => setCreating(false)} title={t("installments.new")} wide>
        {creating && <PlanForm patientId={patientId} onDone={() => setCreating(false)} />}
      </Dialog>
      <CollectDialog installment={collecting} patientId={patientId} onClose={() => setCollecting(null)} />
    </section>
  );
}

export function CollectDialog({ installment, patientId, onClose }: { installment: Installment | null; patientId?: number; onClose: () => void }) {
  const t = useTranslations();
  const { locale } = useSession();
  const queryClient = useQueryClient();
  const collect = useMutation({
    mutationFn: (body: object) => apiFetch(`/installments/${installment!.id}/collect`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      for (const key of [["installment-plans", patientId], ["ledger", patientId], ["treatment", patientId], ["installments-overview"], ["cashbox"]]) {
        queryClient.invalidateQueries({ queryKey: key.filter((k) => k !== undefined) });
      }
      toast.success(`${t("installments.paid")}: ${formatMoney(installment!.amount, locale)}`);
      onClose();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t("common.error")),
  });

  return (
    <Dialog open={!!installment} onClose={onClose} title={t("installments.collect")}>
      {installment && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            collect.mutate({ method: f.get("method"), reference: f.get("reference") || null });
          }}
          className="flex flex-col gap-4"
        >
          <p className="text-lg font-semibold tabular-nums">
            {t("installments.number", { n: installment.number })} · {formatMoney(installment.amount, locale)}
          </p>
          <Field label={t("billing.method")}>
            <Select name="method" defaultValue="cash">
              {METHODS.map((m) => (
                <option key={m} value={m}>
                  {t(`billing.methods.${m}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("billing.reference")} hint={t("common.optional")}>
            <Input name="reference" dir="ltr" />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" loading={collect.isPending}>
              {t("installments.collect")}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

function PlanForm({ patientId, onDone }: { patientId: number; onDone: () => void }) {
  const t = useTranslations();
  const { locale } = useSession();
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ["treatment", patientId], queryFn: () => apiFetch<{ items: TreatmentItem[]; account: Account }>(`/patients/${patientId}/treatment`) });
  const open = (data?.items ?? []).filter((i) => i.status === "diagnosed" || i.status === "planned");
  const [chosen, setChosen] = useState<number[]>([]);
  const [count, setCount] = useState(3);
  const [down, setDown] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const total = open.filter((i) => chosen.includes(i.id)).reduce((s, i) => s + i.price, 0);
  const each = count > 0 ? Math.max(0, total - (toPiasters(down) ?? 0)) / count : 0;

  const save = useMutation({
    mutationFn: (body: object) => apiFetch(`/patients/${patientId}/installment-plans`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["installment-plans", patientId] });
      queryClient.invalidateQueries({ queryKey: ["treatment", patientId] });
      toast.success(t("common.saved"));
      onDone();
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setErrors({});
    save.mutate({ item_ids: chosen, count, first_due_on: f.get("first_due_on"), down_payment: toPiasters(down) ?? 0, notes: f.get("notes") || null });
  }

  if (data && open.length === 0) return <p className="text-sm text-muted">{t("installments.noOpenItems")}</p>;

  const nextMonth = new Date();
  nextMonth.setMonth(nextMonth.getMonth() + 1, 1);

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-3">
      <fieldset className="sm:col-span-3">
        <legend className="mb-2 text-sm font-medium">{t("installments.items")}</legend>
        <div className="flex flex-col gap-2">
          {open.map((i) => (
            <label key={i.id} className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border px-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
              <span className="flex items-center gap-2">
                <input type="checkbox" checked={chosen.includes(i.id)} onChange={(e) => setChosen((c) => (e.target.checked ? [...c, i.id] : c.filter((x) => x !== i.id)))} className="size-4 accent-[var(--primary)]" />
                {locale === "ar" ? i.procedure.name_ar : i.procedure.name_en}
                {i.tooth && <span className="text-xs text-muted">({i.tooth})</span>}
              </span>
              <span className="tabular-nums">{formatMoney(i.price, locale)}</span>
            </label>
          ))}
        </div>
        {errors.item_ids && <p className="mt-1 text-xs text-danger">{errors.item_ids}</p>}
      </fieldset>
      <Field label={t("installments.downPayment")} error={errors.down_payment}>
        <Input value={down} onChange={(e) => setDown(e.target.value)} inputMode="decimal" dir="ltr" placeholder="0" />
      </Field>
      <Field label={t("installments.count")} error={errors.count}>
        <Input type="number" min={2} max={36} value={count} onChange={(e) => setCount(Number(e.target.value))} dir="ltr" />
      </Field>
      <Field label={t("installments.firstDue")} error={errors.first_due_on}>
        <Input name="first_due_on" type="date" required min={isoDate()} defaultValue={isoDate(nextMonth)} dir="ltr" />
      </Field>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-muted px-4 py-3 text-sm sm:col-span-3">
        <span>
          {t("installments.total")}: <strong className="tabular-nums">{formatMoney(total, locale)}</strong>
        </span>
        <span className="text-muted">{t("installments.each", { amount: formatMoney(Math.floor(each), locale) })}</span>
      </div>
      <p className="flex items-start gap-2 text-xs text-muted sm:col-span-3">
        <CalendarClock className="mt-0.5 size-3.5 shrink-0" />
        {t("installments.hint")}
      </p>
      <div className="flex justify-end sm:col-span-3">
        <Button type="submit" loading={save.isPending} disabled={chosen.length === 0}>
          {t("installments.new")}
        </Button>
      </div>
    </form>
  );
}
