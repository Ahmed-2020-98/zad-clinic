"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, Users } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { MonthPicker } from "@/components/finance/finance-tabs";
import { Badge, Card, cx, EmptyState, PageHeader, Spinner } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { formatPercent, isoMonth } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { StaffRow } from "@/lib/types";

/** M-14: everyone working in the branch, their contract and how they did on this month's tasks. */
export function StaffView() {
  const t = useTranslations();
  const { branch } = useSession();
  const [month, setMonth] = useState(isoMonth());
  const { data, isLoading } = useQuery({ queryKey: ["staff", branch?.id, month], queryFn: () => apiFetch<StaffRow[]>(`/staff?month=${month}`) });

  return (
    <>
      <PageHeader title={t("staff.title")} actions={<MonthPicker value={month} onChange={setMonth} />}>
        <p className="max-w-2xl text-sm text-muted">{t("staff.intro")}</p>
      </PageHeader>
      <Card className="overflow-x-auto">
        {isLoading || !data ? (
          <Spinner />
        ) : data.length === 0 ? (
          <EmptyState icon={<Users className="size-8" />}>{t("common.empty")}</EmptyState>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                <th className="px-4 py-3 text-start font-medium">{t("leads.name")}</th>
                <th className="px-4 py-3 text-start font-medium">{t("staff.jobTitle")}</th>
                <th className="px-4 py-3 text-start font-medium">{t("staff.contract")}</th>
                <th className="px-4 py-3 text-start font-medium">{t("staff.tasksMonth")}</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.map((s) => {
                const rate = s.tasks.completion_rate;
                return (
                  <tr key={s.id} className={cx("hover:bg-surface-muted/50", !s.is_active && "opacity-60")}>
                    <td className="px-4 py-3">
                      <Link href={`/staff/${s.id}`} className="font-medium hover:underline">
                        {s.name}
                      </Link>
                      <div className="text-xs text-muted">
                        {s.roles.map((r) => t(`roles.${r}`)).join("، ")}
                        {!s.is_active && ` · ${t("staff.inactive")}`}
                      </div>
                    </td>
                    <td className="px-4 py-3">{s.job_title ?? "—"}</td>
                    <td className="px-4 py-3">
                      {s.contract ? <Badge tone="success">{t(`staff.types.${s.contract.type}`)}</Badge> : <span className="text-xs text-muted">{t("staff.noContract")}</span>}
                    </td>
                    <td className="px-4 py-3">
                      {s.tasks.total === 0 ? (
                        <span className="text-muted">—</span>
                      ) : (
                        <div className="flex items-center gap-3">
                          <div className="h-2 w-24 overflow-hidden rounded-full bg-surface-muted">
                            <div className={cx("h-full rounded-full", (rate ?? 0) >= 8000 ? "bg-success" : (rate ?? 0) >= 5000 ? "bg-warning" : "bg-danger")} style={{ width: `${(rate ?? 0) / 100}%` }} />
                          </div>
                          <span className="tabular-nums">
                            {s.tasks.done}/{s.tasks.total}
                          </span>
                          <span className="text-xs text-muted">
                            {formatPercent(s.tasks.on_time_rate)} {t("staff.onTime")}
                          </span>
                          {s.tasks.overdue > 0 && <Badge tone="danger">{s.tasks.overdue}</Badge>}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-end">
                      <Link href={`/staff/${s.id}`} className="inline-grid size-8 place-items-center rounded-lg hover:bg-surface-muted" aria-label={s.name}>
                        <ChevronLeft className="size-4 ltr:rotate-180" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
