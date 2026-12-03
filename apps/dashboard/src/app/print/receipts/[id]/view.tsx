"use client";

import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { PrintSheet } from "@/components/billing/print-sheet";
import { Spinner } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import { useRequireAuth } from "@/lib/session";
import type { Account, LedgerEntry, PatientRef } from "@/lib/types";

/** Payment / refund receipt (M-07). */
export function PrintReceiptView() {
  const t = useTranslations();
  const { id } = useParams<{ id: string }>();
  const { user, locale } = useRequireAuth();
  const { data } = useQuery({
    queryKey: ["ledger-entry", id],
    queryFn: () => apiFetch<{ entry: LedgerEntry; patient: PatientRef; account: Account }>(`/ledger/${id}`),
    enabled: !!user,
  });
  if (!data) return <Spinner />;
  const { entry, patient, account } = data;
  const when = formatDateTime(entry.created_at, locale, { dateStyle: "medium", timeStyle: "short" });

  return (
    <PrintSheet ready branchId={entry.branch.id} patient={{ name: patient.full_name }} date={formatDateTime(entry.created_at, locale, { dateStyle: "medium" })}>
      <h1 className="mb-1 text-center text-lg font-bold">
        {t("billing.receipt")} — {t(`billing.types.${entry.type}`)}
      </h1>
      <p className="mb-5 text-center text-xs text-gray-500" dir="ltr">
        #{entry.id} · {when}
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        <dt className="text-gray-500">{entry.type === "payment" ? t("billing.received") : t("billing.forPatient")}</dt>
        <dd className="font-semibold">
          {patient.full_name} <span className="text-xs text-gray-500">({patient.file_number})</span>
        </dd>
        <dt className="text-gray-500">{t("billing.amountLabel")}</dt>
        <dd className="text-xl font-bold">{formatMoney(entry.amount, locale)}</dd>
        <dt className="text-gray-500">{t("billing.method")}</dt>
        <dd>
          {entry.method ? t(`billing.methods.${entry.method}`) : "—"}
          {entry.reference && <span dir="ltr"> · {entry.reference}</span>}
        </dd>
        {entry.notes && (
          <>
            <dt className="text-gray-500">{t("billing.notes")}</dt>
            <dd>{entry.notes}</dd>
          </>
        )}
        <dt className="text-gray-500">{account.balance > 0 ? t("billing.balanceNow") : t("billing.creditNow")}</dt>
        <dd>{formatMoney(account.balance > 0 ? account.balance : account.credit, locale)}</dd>
      </dl>
      {entry.voided_at && <p className="mt-4 rounded border border-red-400 p-2 text-center font-bold text-red-700">{t("billing.voided")}</p>}
      <div className="mt-12 flex justify-between text-xs text-gray-600">
        <span>
          {t("billing.signature")}: {entry.creator.name}
        </span>
        <span>____________________</span>
      </div>
    </PrintSheet>
  );
}
