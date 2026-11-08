"use client";

import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { usePatientLedger } from "@/components/billing/patient-account";
import { PrintSheet } from "@/components/billing/print-sheet";
import { Spinner } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { formatBalance, formatMoney } from "@/lib/format";
import { useRequireAuth } from "@/lib/session";
import type { Patient } from "@/lib/types";

/** Account statement: every valid entry with running balance; the last line equals the account balance (P3 acceptance). */
export function PrintStatementView() {
  const t = useTranslations();
  const { id } = useParams<{ id: string }>();
  const patientId = Number(id);
  const { user, locale, branch } = useRequireAuth();
  const { data: patient } = useQuery({ queryKey: ["patient", patientId], queryFn: () => apiFetch<Patient>(`/patients/${patientId}`), enabled: !!user });
  const { data: ledger } = usePatientLedger(patientId);
  if (!patient || !ledger) return <Spinner />;

  const rows = ledger.entries.filter((e) => !e.voided_at);
  const fmt = (n: number) => formatMoney(n, locale);
  const a = ledger.account;

  return (
    <PrintSheet ready size="A4" branchName={branch ? (locale === "ar" ? branch.name_ar : branch.name_en) : undefined}>
      <h1 className="mb-1 text-lg font-bold">{t("billing.statementTitle")}</h1>
      <p className="mb-4 text-sm">
        {patient.full_name} · {patient.file_number} · <span dir="ltr">{patient.phone}</span>
      </p>
      <table className="w-full border-collapse text-[12px]">
        <thead>
          <tr className="border-b-2 border-gray-800 text-start">
            <th className="py-1.5 text-start">{t("billing.date")}</th>
            <th className="py-1.5 text-start">{t("billing.notes")}</th>
            <th className="py-1.5 text-start">{t("billing.types.charge")}</th>
            <th className="py-1.5 text-start">{t("billing.payments")}</th>
            <th className="py-1.5 text-start">{t("billing.runningBalance")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => {
            const debit = e.type === "charge" || e.type === "refund";
            return (
              <tr key={e.id} className="border-b border-gray-200">
                <td className="py-1.5">{new Date(e.created_at).toLocaleDateString(locale === "ar" ? "ar-EG" : "en-GB")}</td>
                <td className="py-1.5">
                  {t(`billing.types.${e.type}`)}
                  {e.method && ` · ${t(`billing.methods.${e.method}`)}`}
                  {e.notes && ` · ${e.notes}`}
                </td>
                <td className="py-1.5">{debit ? fmt(e.amount) : ""}</td>
                <td className="py-1.5">{debit ? "" : fmt(e.amount)}</td>
                <td className="py-1.5 font-semibold">{formatBalance(e.running_balance, locale)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <dl className="ms-auto mt-5 grid w-72 grid-cols-2 gap-y-1 text-sm">
        <dt>{t("billing.charges")}</dt>
        <dd className="text-end">{fmt(a.charges)}</dd>
        <dt>{t("billing.payments")}</dt>
        <dd className="text-end">{fmt(a.payments)}</dd>
        <dt>{t("billing.discounts")}</dt>
        <dd className="text-end">{fmt(a.discounts)}</dd>
        <dt>{t("billing.refunds")}</dt>
        <dd className="text-end">{fmt(a.refunds)}</dd>
        <dt className="border-t border-gray-800 pt-1 font-bold">{a.balance > 0 ? t("billing.balance") : t("billing.credit")}</dt>
        <dd className="border-t border-gray-800 pt-1 text-end font-bold">{fmt(a.balance > 0 ? a.balance : a.credit)}</dd>
      </dl>
      <p className="mt-8 text-[11px] text-gray-500">{t("billing.printedAt", { date: new Date().toLocaleString(locale === "ar" ? "ar-EG" : "en-GB") })}</p>
    </PrintSheet>
  );
}
