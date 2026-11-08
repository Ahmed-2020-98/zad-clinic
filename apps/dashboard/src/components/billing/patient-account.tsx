"use client";

import { useQuery } from "@tanstack/react-query";
import { Ban, FileText, Printer, Wallet } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { formatBalance, formatMoney } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { Account, LedgerEntry } from "@/lib/types";
import { Badge, Button, Card, cx, EmptyState, Spinner } from "../ui";
import { InstallmentPlans } from "./installment-plans";
import { MoneyDialog, VoidDialog, type MoneyAction } from "./money-dialogs";

export function usePatientLedger(patientId: number) {
  return useQuery({
    queryKey: ["ledger", patientId],
    queryFn: () => apiFetch<{ entries: LedgerEntry[]; account: Account }>(`/patients/${patientId}/ledger`),
  });
}

/** Headline numbers of the account; balance > 0 means the patient owes. */
export function AccountSummary({ account }: { account: Account }) {
  const t = useTranslations("billing");
  const { locale } = useSession();
  const owes = account.balance > 0;
  const tiles = [
    { label: t("charges"), value: account.charges },
    { label: t("payments"), value: account.payments },
    { label: t("discounts"), value: account.discounts },
    { label: t("planned"), value: account.planned },
  ];

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <Card className={cx("p-4 lg:col-span-1", owes ? "border-danger/40 bg-danger-soft" : account.credit > 0 ? "border-success/40 bg-success-soft" : "")}>
        <div className="text-xs text-muted">{owes ? t("balance") : account.credit > 0 ? t("credit") : t("settled")}</div>
        <div className={cx("mt-1 text-2xl font-bold tabular-nums", owes ? "text-danger" : account.credit > 0 ? "text-success" : "")}>
          {formatMoney(owes ? account.balance : account.credit, locale)}
        </div>
      </Card>
      {tiles.map((tile) => (
        <Card key={tile.label} className="p-4">
          <div className="text-xs text-muted">{tile.label}</div>
          <div className="mt-1 text-lg font-semibold tabular-nums">{formatMoney(tile.value, locale)}</div>
        </Card>
      ))}
    </div>
  );
}

export function PatientAccount({ patientId }: { patientId: number }) {
  const t = useTranslations();
  const { can, locale } = useSession();
  const { data, isLoading } = usePatientLedger(patientId);
  const [action, setAction] = useState<MoneyAction | null>(null);
  const [voiding, setVoiding] = useState<LedgerEntry | null>(null);

  if (isLoading || !data) return <Spinner />;
  const { account, entries } = data;

  return (
    <div className="flex flex-col gap-5">
      <AccountSummary account={account} />

      <div className="flex flex-wrap gap-2">
        {can("billing.collect") && (
          <Button onClick={() => setAction("payment")}>
            <Wallet className="size-4" />
            {t("billing.collect")}
          </Button>
        )}
        {can("billing.discount") && (
          <Button variant="secondary" onClick={() => setAction("discount")}>
            {t("billing.discount")}
          </Button>
        )}
        {can("billing.void") && account.credit > 0 && (
          <Button variant="secondary" onClick={() => setAction("refund")}>
            {t("billing.refund")}
          </Button>
        )}
        <Link href={`/print/statements/${patientId}`} target="_blank" className="inline-flex h-10 items-center gap-2 rounded-lg border border-border px-4 text-sm hover:bg-surface-muted">
          <FileText className="size-4" />
          {t("billing.statement")}
        </Link>
      </div>

      <InstallmentPlans patientId={patientId} />

      <Card className="overflow-x-auto">
        {entries.length === 0 ? (
          <EmptyState>{t("common.empty")}</EmptyState>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                {["date", "entries", "amount", "runningBalance", "by"].map((k) => (
                  <th key={k} className="px-4 py-3 text-start font-medium">
                    {k === "entries" ? t("billing.notes") : t(`billing.${k}`)}
                  </th>
                ))}
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {[...entries].reverse().map((e) => {
                const out = e.type === "charge" || e.type === "refund";
                return (
                  <tr key={e.id} className={e.voided_at ? "opacity-55" : undefined}>
                    <td className="whitespace-nowrap px-4 py-3 text-muted">{new Date(e.created_at).toLocaleDateString(locale === "ar" ? "ar-EG" : "en-GB")}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={e.type === "charge" ? "neutral" : e.type === "payment" ? "success" : e.type === "discount" ? "accent" : "warning"}>
                          {t(`billing.types.${e.type}`)}
                        </Badge>
                        {e.method && <span className="text-xs text-muted">{t(`billing.methods.${e.method}`)}</span>}
                        <span className={e.voided_at ? "line-through" : undefined}>{e.notes}</span>
                      </div>
                      {e.voided_at && (
                        <div className="mt-1 text-xs text-danger">
                          {t("billing.voidedBy", { name: e.voider?.name ?? "", reason: e.void_reason ?? "" })}
                        </div>
                      )}
                    </td>
                    <td className={cx("whitespace-nowrap px-4 py-3 font-semibold tabular-nums", e.voided_at ? "line-through" : out ? "text-danger" : "text-success")}>
                      {out ? "+" : "−"} {formatMoney(e.amount, locale)}
                    </td>
                    <td className={cx("whitespace-nowrap px-4 py-3 tabular-nums", (e.running_balance ?? 0) < 0 && "text-success")}>{formatBalance(e.running_balance, locale)}</td>
                    <td className="px-4 py-3 text-muted">{e.creator.name}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        {(e.type === "payment" || e.type === "refund") && !e.voided_at && (
                          <Link
                            href={`/print/receipts/${e.id}`}
                            target="_blank"
                            className="grid size-8 place-items-center rounded-lg hover:bg-surface-muted"
                            aria-label={t("billing.receipt")}
                            title={t("billing.receipt")}
                          >
                            <Printer className="size-4" />
                          </Link>
                        )}
                        {can("billing.void") && e.type !== "charge" && !e.voided_at && (
                          <button
                            type="button"
                            onClick={() => setVoiding(e)}
                            className="grid size-8 place-items-center rounded-lg text-danger hover:bg-danger-soft"
                            aria-label={t("billing.void")}
                            title={t("billing.void")}
                          >
                            <Ban className="size-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      <MoneyDialog patientId={patientId} action={action} onClose={() => setAction(null)} />
      <VoidDialog entry={voiding} patientId={patientId} onClose={() => setVoiding(null)} />
    </div>
  );
}
