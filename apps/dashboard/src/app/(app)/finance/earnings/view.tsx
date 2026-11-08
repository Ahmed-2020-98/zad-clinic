"use client";

import { useQuery } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { MonthPicker } from "@/components/finance/finance-tabs";
import { Card, PageHeader, Spinner } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { formatMoney, isoMonth } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { EarningsIndex } from "@/lib/types";

/** M-09 overview: every doctor's month at a glance. */
export function EarningsView() {
  const t = useTranslations();
  const { can, locale } = useSession();
  const [month, setMonth] = useState(isoMonth());
  const { data, isLoading } = useQuery({ queryKey: ["earnings", "all", month], queryFn: () => apiFetch<EarningsIndex>(`/earnings?month=${month}`) });
  const m = (n: number | undefined) => formatMoney(n ?? 0, locale);
  const showProfit = can("reports.profit");

  return (
    <>
      <PageHeader title={t("earnings.title")} actions={<MonthPicker value={month} onChange={setMonth} />}>
        <p className="mt-1 text-sm text-muted">{t("earnings.formula")}</p>
      </PageHeader>
      <Card className="overflow-x-auto">
        {isLoading || !data ? (
          <Spinner />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                <th className="px-4 py-3 text-start font-medium">{t("appointments.doctor")}</th>
                <th className="px-4 py-3 text-start font-medium">{t("earnings.scheme")}</th>
                <th className="px-4 py-3 text-end font-medium">{t("earnings.cases")}</th>
                <th className="px-4 py-3 text-end font-medium">{t("earnings.net")}</th>
                <th className="px-4 py-3 text-end font-medium">{t("earnings.earned")}</th>
                <th className="px-4 py-3 text-end font-medium">{t("earnings.paid")}</th>
                <th className="px-4 py-3 text-end font-medium">{t("earnings.remaining")}</th>
                {showProfit && <th className="px-4 py-3 text-end font-medium">{t("earnings.centerProfit")}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border tabular-nums">
              {data.doctors.map(({ doctor, scheme, totals, missing_rates }) => (
                <tr key={doctor.id} className="hover:bg-surface-muted/60">
                  <td className="px-4 py-3">
                    <Link href={`/finance/earnings/${doctor.id}?month=${month}`} className="font-medium text-primary hover:underline">
                      {doctor.name}
                    </Link>
                    {missing_rates.length > 0 && <TriangleAlert className="ms-1 inline size-3.5 text-warning" aria-label={t("earnings.missingRates", { names: missing_rates.join("، ") })} />}
                  </td>
                  <td className="px-4 py-3 text-muted">{scheme ? t(`earnings.schemes.${scheme}`) : t("earnings.noScheme")}</td>
                  <td className="px-4 py-3 text-end">{totals.cases}</td>
                  <td className="px-4 py-3 text-end">{m(totals.net)}</td>
                  <td className="px-4 py-3 text-end font-semibold">{m(totals.earned)}</td>
                  <td className="px-4 py-3 text-end text-muted">{m(totals.paid)}</td>
                  <td className="px-4 py-3 text-end font-semibold text-primary">{m(totals.remaining)}</td>
                  {showProfit && <td className="px-4 py-3 text-end">{m(totals.center_profit)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
