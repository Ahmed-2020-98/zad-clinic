"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Download, Plus, Receipt } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { METHODS } from "@/components/billing/money-dialogs";
import { MonthPicker } from "@/components/finance/finance-tabs";
import { Badge, Button, Card, cx, Dialog, EmptyState, Field, Input, PageHeader, Select, Spinner } from "@/components/ui";
import { apiFetch, apiHeaders } from "@/lib/api";
import { formatDate, formatMoney, isoDate, isoMonth, toPiasters } from "@/lib/format";
import { fieldErrors } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { Expense, ExpenseCategory, ExpenseMonth } from "@/lib/types";

const CATEGORIES: ExpenseCategory[] = ["rent", "utilities", "suppliers", "marketing", "salaries", "maintenance", "payables", "other"];

/** M-11: branch expenses by month, with totals per category and an Excel export. */
export function ExpensesView() {
  const t = useTranslations();
  const { locale, branch } = useSession();
  const [month, setMonth] = useState(isoMonth());
  const [adding, setAdding] = useState(false);
  const [voiding, setVoiding] = useState<Expense | null>(null);
  const [exporting, setExporting] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ["expenses", branch?.id, month], queryFn: () => apiFetch<ExpenseMonth>(`/expenses?month=${month}`) });

  // A plain link would not carry the branch header, so download through fetch.
  async function exportCsv() {
    setExporting(true);
    try {
      const res = await fetch(`/api/expenses/export?month=${month}`, { credentials: "include", headers: apiHeaders() });
      if (!res.ok) throw new Error(String(res.status));
      const url = URL.createObjectURL(await res.blob());
      const a = Object.assign(document.createElement("a"), { href: url, download: `expenses-${branch?.code ?? ""}-${month}.csv` });
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error(t("common.error"));
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <PageHeader
        title={t("finance.tabs.expenses")}
        actions={
          <>
            <MonthPicker value={month} onChange={setMonth} />
            <Button variant="secondary" onClick={exportCsv} loading={exporting}>
              <Download className="size-4" />
              {t("expenses.export")}
            </Button>
            <Button onClick={() => setAdding(true)}>
              <Plus className="size-4" />
              {t("expenses.new")}
            </Button>
          </>
        }
      />
      {isLoading || !data ? (
        <Spinner />
      ) : (
        <div className="flex flex-col gap-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Card className="border-primary/40 bg-primary/5 p-4 lg:col-span-1">
              <div className="text-xs text-muted">{t("expenses.total")}</div>
              <div className="mt-1 text-xl font-bold tabular-nums">{formatMoney(data.total, locale)}</div>
            </Card>
            {CATEGORIES.filter((c) => data.by_category[c] > 0).map((c) => (
              <Card key={c} className="p-4">
                <div className="truncate text-xs text-muted">{t(`expenses.categories.${c}`)}</div>
                <div className="mt-1 font-semibold tabular-nums">{formatMoney(data.by_category[c], locale)}</div>
              </Card>
            ))}
          </div>
          <Card className="overflow-x-auto">
            {data.expenses.length === 0 ? (
              <EmptyState icon={<Receipt className="size-8" />}>{t("expenses.none")}</EmptyState>
            ) : (
              <table className="w-full text-sm">
                <thead className="border-b border-border text-xs text-muted">
                  <tr>
                    <th className="px-4 py-3 text-start font-medium">{t("expenses.spentOn")}</th>
                    <th className="px-4 py-3 text-start font-medium">{t("expenses.category")}</th>
                    <th className="px-4 py-3 text-start font-medium">{t("expenses.payee")}</th>
                    <th className="px-4 py-3 text-start font-medium">{t("billing.method")}</th>
                    <th className="px-4 py-3 text-start font-medium">{t("expenses.amount")}</th>
                    <th className="px-4 py-3 text-start font-medium">{t("billing.by")}</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.expenses.map((e) => (
                    <tr key={e.id} className={e.voided_at ? "opacity-55" : undefined}>
                      <td className="whitespace-nowrap px-4 py-3">{formatDate(e.spent_on, locale)}</td>
                      <td className="px-4 py-3">
                        <Badge>{t(`expenses.categories.${e.category}`)}</Badge>
                        {e.notes && <div className="mt-1 text-xs text-muted">{e.notes}</div>}
                        {e.voided_at && <div className="mt-1 text-xs text-danger">{t("billing.voidedBy", { name: e.voider?.name ?? "", reason: e.void_reason ?? "" })}</div>}
                      </td>
                      <td className="px-4 py-3">{e.payee ?? "—"}</td>
                      <td className="px-4 py-3 text-muted">{t(`billing.methods.${e.method}`)}</td>
                      <td className={cx("whitespace-nowrap px-4 py-3 font-semibold tabular-nums", e.voided_at && "line-through")}>{formatMoney(e.amount, locale)}</td>
                      <td className="px-4 py-3 text-muted">{e.creator.name}</td>
                      <td className="px-4 py-3">
                        {!e.voided_at && (
                          <button type="button" onClick={() => setVoiding(e)} className="grid size-8 place-items-center rounded-lg text-danger hover:bg-danger-soft" aria-label={t("expenses.void")} title={t("expenses.void")}>
                            <Ban className="size-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      )}
      <Dialog open={adding} onClose={() => setAdding(false)} title={t("expenses.new")}>
        {adding && <ExpenseForm onDone={() => setAdding(false)} />}
      </Dialog>
      <Dialog open={!!voiding} onClose={() => setVoiding(null)} title={t("expenses.void")}>
        {voiding && <VoidForm expense={voiding} onDone={() => setVoiding(null)} />}
      </Dialog>
    </>
  );
}

function ExpenseForm({ onDone }: { onDone: () => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: (body: object) => apiFetch("/expenses", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["expenses"] });
      toast.success(t("common.saved"));
      onDone();
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const amount = toPiasters(f.get("amount"));
    if (!amount) return setErrors({ amount: t("expenses.amount") });
    save.mutate({
      category: f.get("category"),
      amount,
      spent_on: f.get("spent_on"),
      payee: f.get("payee") || null,
      method: f.get("method"),
      reference: f.get("reference") || null,
      notes: f.get("notes") || null,
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field label={t("expenses.category")} error={errors.category}>
        <Select name="category" defaultValue="utilities" autoFocus>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {t(`expenses.categories.${c}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("expenses.amount")} error={errors.amount}>
        <Input name="amount" inputMode="decimal" required dir="ltr" className="font-semibold tabular-nums" />
      </Field>
      <Field label={t("expenses.spentOn")} error={errors.spent_on}>
        <Input name="spent_on" type="date" required defaultValue={isoDate()} max={isoDate()} dir="ltr" />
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
      <Field label={t("expenses.payee")}>
        <Input name="payee" />
      </Field>
      <Field label={t("billing.reference")} hint={t("common.optional")}>
        <Input name="reference" dir="ltr" />
      </Field>
      <Field label={t("billing.notes")} className="sm:col-span-2">
        <Input name="notes" />
      </Field>
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" loading={save.isPending}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}

function VoidForm({ expense, onDone }: { expense: Expense; onDone: () => void }) {
  const t = useTranslations();
  const { locale } = useSession();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string>();
  const save = useMutation({
    mutationFn: (reason: string) => apiFetch(`/expenses/${expense.id}/void`, { method: "POST", body: JSON.stringify({ reason }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["expenses"] });
      onDone();
    },
    onError: (e) => setError(fieldErrors(e).reason ?? (e as Error).message),
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(String(new FormData(e.currentTarget).get("reason")));
      }}
      className="flex flex-col gap-4"
    >
      <p className="text-sm">
        {t(`expenses.categories.${expense.category}`)} · <strong>{formatMoney(expense.amount, locale)}</strong>
      </p>
      <Field label={t("expenses.voidReason")} error={error}>
        <Input name="reason" required minLength={3} autoFocus />
      </Field>
      <div className="flex justify-end">
        <Button type="submit" variant="danger" loading={save.isPending}>
          {t("expenses.void")}
        </Button>
      </div>
    </form>
  );
}
