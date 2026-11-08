"use client";

import { useQuery } from "@tanstack/react-query";
import { AlarmClock } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { CollectDialog } from "@/components/billing/installment-plans";
import { MonthPicker } from "@/components/finance/finance-tabs";
import { Badge, Button, Card, EmptyState, PageHeader, Spinner } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { formatDate, formatMoney, isoMonth } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { InstallmentOverview, InstallmentWithPlan } from "@/lib/types";

/** M-08 branch view: expected vs collected this month, and every overdue installment until it is collected. */
export function InstallmentsView() {
  const t = useTranslations();
  const { can, locale, branch } = useSession();
  const [month, setMonth] = useState(isoMonth());
  const [collecting, setCollecting] = useState<InstallmentWithPlan | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ["installments-overview", branch?.id, month],
    queryFn: () => apiFetch<InstallmentOverview>(`/installments/overview?month=${month}`),
  });

  const row = (inst: InstallmentWithPlan) => (
    <tr key={inst.id}>
      <td className="px-4 py-3">
        <Link href={`/patients/${inst.plan.patient.id}`} className="font-medium hover:underline">
          {inst.plan.patient.full_name}
        </Link>
        <div className="text-xs text-muted" dir="ltr">
          <span className="block text-end rtl:text-start">{inst.plan.patient.phone}</span>
        </div>
      </td>
      <td className="px-4 py-3 text-muted">
        #{inst.plan.id} · {t("installments.number", { n: inst.number })}
      </td>
      <td className="px-4 py-3">{formatDate(inst.due_on, locale)}</td>
      <td className="px-4 py-3 font-semibold tabular-nums">{formatMoney(inst.amount, locale)}</td>
      <td className="px-4 py-3">
        {inst.paid_at ? (
          <Badge tone="success">{t("installments.paid")}</Badge>
        ) : can("billing.collect") ? (
          <Button size="sm" onClick={() => setCollecting(inst)}>
            {t("installments.collect")}
          </Button>
        ) : inst.overdue ? (
          <Badge tone="danger">{t("installments.overdueBadge")}</Badge>
        ) : null}
      </td>
    </tr>
  );

  const table = (list: InstallmentWithPlan[]) => (
    <table className="w-full text-sm">
      <tbody className="divide-y divide-border">{list.map(row)}</tbody>
    </table>
  );

  return (
    <>
      <PageHeader title={t("finance.tabs.installments")} actions={<MonthPicker value={month} onChange={setMonth} />} />
      {isLoading || !data ? (
        <Spinner />
      ) : (
        <div className="flex flex-col gap-5">
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { label: t("installments.expected"), value: data.expected },
              { label: t("installments.collected"), value: data.collected, tone: "text-success" },
              { label: t("installments.remaining"), value: data.expected - data.collected, tone: "text-danger" },
            ].map((tile) => (
              <Card key={tile.label} className="p-4">
                <div className="text-xs text-muted">{tile.label}</div>
                <div className={`mt-1 text-xl font-bold tabular-nums ${tile.tone ?? ""}`}>{formatMoney(tile.value, locale)}</div>
              </Card>
            ))}
          </div>
          <Card className={data.overdue.length ? "border-danger/40" : undefined}>
            <h2 className="flex items-center gap-2 border-b border-border px-4 py-3 font-semibold">
              <AlarmClock className="size-4 text-danger" />
              {t("installments.overdueTitle")} <Badge tone={data.overdue.length ? "danger" : "neutral"}>{data.overdue.length}</Badge>
            </h2>
            <div className="overflow-x-auto">{data.overdue.length ? table(data.overdue) : <EmptyState>{t("installments.noOverdue")}</EmptyState>}</div>
          </Card>
          <Card>
            <h2 className="border-b border-border px-4 py-3 font-semibold">{t("installments.monthList")}</h2>
            <div className="overflow-x-auto">{data.installments.length ? table(data.installments) : <EmptyState>{t("common.empty")}</EmptyState>}</div>
          </Card>
        </div>
      )}
      <CollectDialog installment={collecting} patientId={collecting?.plan.patient.id} onClose={() => setCollecting(null)} />
    </>
  );
}
