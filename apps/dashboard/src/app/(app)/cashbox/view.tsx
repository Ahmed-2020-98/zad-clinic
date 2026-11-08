"use client";

import { useQuery } from "@tanstack/react-query";
import { Wallet } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { METHODS } from "@/components/billing/money-dialogs";
import { Badge, Card, cx, EmptyState, Input, PageHeader, Spinner } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { formatMoney, formatTime, isoDate } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { Cashbox } from "@/lib/types";

/** M-07: the branch's daily cash box, by method and by employee. */
export function CashboxView() {
  const t = useTranslations();
  const { locale, branch } = useSession();
  const [date, setDate] = useState(isoDate());
  const { data, isLoading } = useQuery({
    queryKey: ["cashbox", branch?.id, date],
    queryFn: () => apiFetch<Cashbox>(`/cashbox?date=${date}`),
    refetchInterval: 60_000,
  });

  return (
    <>
      <PageHeader
        title={t("billing.cashbox")}
        actions={<Input type="date" value={date} max={isoDate()} onChange={(e) => e.target.value && setDate(e.target.value)} className="w-44" dir="ltr" />}
      >
        <p className="text-sm text-muted">{branch ? (locale === "ar" ? branch.name_ar : branch.name_en) : ""}</p>
      </PageHeader>
      {isLoading || !data ? (
        <Spinner />
      ) : (
        <div className="flex flex-col gap-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <Card className="border-primary/40 bg-primary/5 p-4">
              <div className="text-xs text-muted">{t("billing.net")}</div>
              <div className="mt-1 text-2xl font-bold tabular-nums">{formatMoney(data.net, locale)}</div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-muted">{t("billing.payments")}</div>
              <div className="mt-1 text-lg font-semibold tabular-nums text-success">{formatMoney(data.payments, locale)}</div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-muted">{t("billing.refunds")}</div>
              <div className="mt-1 text-lg font-semibold tabular-nums text-danger">{formatMoney(data.refunds, locale)}</div>
            </Card>
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="p-4">
              <h2 className="mb-3 font-semibold">{t("billing.byMethod")}</h2>
              <dl className="divide-y divide-border text-sm">
                {METHODS.map((m) => (
                  <div key={m} className="flex justify-between py-2">
                    <dt>{t(`billing.methods.${m}`)}</dt>
                    <dd className="font-semibold tabular-nums">{formatMoney(data.by_method[m], locale)}</dd>
                  </div>
                ))}
              </dl>
            </Card>
            <Card className="p-4">
              <h2 className="mb-3 font-semibold">{t("billing.byUser")}</h2>
              {data.by_user.length === 0 ? (
                <p className="text-sm text-muted">—</p>
              ) : (
                <dl className="divide-y divide-border text-sm">
                  {data.by_user.map((u) => (
                    <div key={u.name} className="flex justify-between py-2">
                      <dt>{u.name}</dt>
                      <dd className="font-semibold tabular-nums">{formatMoney(u.total, locale)}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </Card>
          </div>
          <Card className="overflow-x-auto">
            {data.entries.length === 0 ? (
              <EmptyState icon={<Wallet className="size-8" />}>{t("billing.noMoney")}</EmptyState>
            ) : (
              <table className="w-full text-sm">
                <thead className="border-b border-border text-xs text-muted">
                  <tr>
                    <th className="px-4 py-3 text-start font-medium">{t("billing.date")}</th>
                    <th className="px-4 py-3 text-start font-medium">{t("billing.patient")}</th>
                    <th className="px-4 py-3 text-start font-medium">{t("billing.method")}</th>
                    <th className="px-4 py-3 text-start font-medium">{t("billing.amount")}</th>
                    <th className="px-4 py-3 text-start font-medium">{t("billing.by")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.entries.map((e) => (
                    <tr key={e.id} className={e.voided_at ? "opacity-55" : undefined}>
                      <td className="px-4 py-3 text-muted">{formatTime(e.created_at, locale)}</td>
                      <td className="px-4 py-3">
                        <Link href={`/patients/${e.patient.id}`} className="font-medium hover:underline">
                          {e.patient.full_name}
                        </Link>
                        {e.voided_at && <Badge className="ms-2">{t("billing.voided")}</Badge>}
                      </td>
                      <td className="px-4 py-3">{e.method ? t(`billing.methods.${e.method}`) : "—"}</td>
                      <td className={cx("px-4 py-3 font-semibold tabular-nums", e.voided_at && "line-through", e.type === "refund" ? "text-danger" : "text-success")}>
                        {e.type === "refund" ? "−" : "+"} {formatMoney(e.amount, locale)}
                      </td>
                      <td className="px-4 py-3 text-muted">{e.creator.name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
