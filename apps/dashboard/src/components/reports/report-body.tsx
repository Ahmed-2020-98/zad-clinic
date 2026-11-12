"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { formatMoney, formatPercent } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { ManagementReport } from "@/lib/types";
import { Card, cx, EmptyState } from "../ui";

/** The report itself, shared by the screen and the print / PDF page. */
export function ReportBody({ report, print = false }: { report: ManagementReport; print?: boolean }) {
  const t = useTranslations("reports");
  const tc = useTranslations("treatment.categories");
  const { locale } = useSession();
  const money = (n: number) => formatMoney(n, locale);
  const s = report.summary;
  const branchName = (id: number) => {
    const b = report.branches.find((x) => x.id === id);
    return b ? (locale === "ar" ? b.name_ar : b.name_en) : String(id);
  };

  const tiles: { label: string; value: ReactNode; hint?: string; strong?: boolean }[] = [
    { label: t("summary.net"), value: money(s.net), hint: t("netHint"), strong: true },
    { label: t("summary.collections"), value: money(s.collections), strong: true },
    { label: t("summary.revenue"), value: money(s.revenue) },
    { label: t("summary.expenses"), value: money(s.expenses) },
    { label: t("summary.procedures"), value: s.procedures },
    { label: t("summary.patients_treated"), value: s.patients_treated },
    { label: t("summary.new_patients"), value: s.new_patients },
    { label: t("summary.visits"), value: s.visits },
    { label: t("summary.avg_wait"), value: s.avg_wait_minutes == null ? "—" : t("minutes", { n: s.avg_wait_minutes }) },
    { label: t("summary.no_show"), value: formatPercent(s.no_show_rate) },
    { label: t("summary.new_ortho"), value: s.new_ortho_cases },
    { label: t("summary.overdue"), value: `${report.installments_overdue.count} · ${money(report.installments_overdue.amount)}` },
  ];

  return (
    <div className={cx("flex flex-col", print ? "gap-3" : "gap-5")}>
      <div className={cx("grid gap-3", print ? "grid-cols-4" : "sm:grid-cols-2 lg:grid-cols-4")}>
        {tiles.map((tile) => (
          <Box print={print} key={tile.label}>
            <div className="text-xs text-muted print:text-gray-600" title={tile.hint}>
              {tile.label}
            </div>
            <div className={cx("mt-1 font-semibold tabular-nums", tile.strong ? "text-xl" : "text-base")}>{tile.value}</div>
          </Box>
        ))}
      </div>

      {report.profit && (
        <Box print={print} className={print ? "" : "border-accent/50 bg-accent/5"}>
          <h2 className="mb-3 flex flex-wrap items-baseline gap-2 font-semibold">
            {t("profit.title")} <span className="text-xs font-normal text-muted">{t("profit.owner")}</span>
          </h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm tabular-nums">
            <Figure label={t("profit.net_revenue")} value={money(report.profit.net_revenue)} />
            <span className="text-muted">−</span>
            <Figure label={t("profit.doctor_pay")} value={money(report.profit.doctor_pay)} />
            <span className="text-muted">−</span>
            <Figure label={t("profit.expenses")} value={money(report.profit.expenses)} />
            <span className="text-muted">−</span>
            <Figure label={t("profit.consumables")} value={money(report.profit.consumables)} />
            <span className="text-muted">=</span>
            <Figure label={t("profit.profit")} value={money(report.profit.profit)} big tone={report.profit.profit < 0 ? "danger" : "success"} />
          </div>
          <p className="mt-2 text-xs text-muted">{t("profit.hint")}</p>
        </Box>
      )}

      {report.by_category.length === 0 ? (
        <Box print={print}>
          <EmptyState>{t("empty")}</EmptyState>
        </Box>
      ) : (
        <div className={cx("grid gap-5", !print && "xl:grid-cols-2")}>
          <Box print={print}>
            <h2 className="mb-3 font-semibold">{t("byCategory")}</h2>
            <Bars rows={report.by_category.map((r) => ({ key: r.category, label: tc(r.category), value: r.net, cases: r.cases }))} total={s.net} money={money} />
          </Box>
          <Box print={print}>
            <h2 className="mb-3 font-semibold">{t("byDoctor")}</h2>
            <Table
              head={[t("byDoctor"), t("cols.cases"), t("cols.patients"), t("cols.revenue"), t("cols.net")]}
              rows={report.by_doctor.map((r) => [r.doctor.name, r.cases, r.patients, money(r.revenue), money(r.net)])}
            />
          </Box>
          {report.by_branch.length > 1 && (
            <Box print={print}>
              <h2 className="mb-3 font-semibold">{t("byBranch")}</h2>
              <Table
                head={[t("byBranch"), t("cols.cases"), t("cols.net"), t("cols.collections")]}
                rows={report.by_branch.map((r) => [branchName(r.branch_id), r.cases, money(r.net), money(r.collections)])}
              />
            </Box>
          )}
          <Box print={print}>
            <h2 className="mb-3 font-semibold">{t("top")}</h2>
            <Table
              head={[t("top"), t("cols.cases"), t("cols.discounts"), t("cols.lab"), t("cols.net")]}
              rows={report.top_procedures.map((r) => [locale === "ar" ? r.procedure.name_ar : r.procedure.name_en, r.cases, money(r.discounts), money(r.lab), money(r.net)])}
            />
          </Box>
        </div>
      )}
    </div>
  );
}

function Box({ print, className, children }: { print: boolean; className?: string; children: ReactNode }) {
  return print ? <section className={cx("rounded border border-gray-300 p-2", className)}>{children}</section> : <Card className={cx("p-4", className)}>{children}</Card>;
}

function Figure({ label, value, big, tone }: { label: string; value: string; big?: boolean; tone?: "success" | "danger" }) {
  return (
    <div>
      <div className="text-xs text-muted">{label}</div>
      <div className={cx("font-semibold", big && "text-xl", tone === "success" && "text-success", tone === "danger" && "text-danger")}>{value}</div>
    </div>
  );
}

function Bars({ rows, total, money }: { rows: { key: string; label: string; value: number; cases: number }[]; total: number; money: (n: number) => string }) {
  const top = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((r) => (
        <li key={r.key} className="text-sm">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="font-medium">
              {r.label} <span className="text-xs font-normal text-muted">({r.cases})</span>
            </span>
            <span className="tabular-nums">
              {money(r.value)} <span className="text-xs text-muted">{total > 0 ? `${Math.round((r.value / total) * 100)}%` : ""}</span>
            </span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-surface-muted print:bg-gray-100">
            <div className="h-full rounded-full bg-primary print:bg-[#02505f]" style={{ width: `${Math.max(2, (r.value / top) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Table({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b border-border text-xs text-muted">
          <tr>
            {head.map((h, i) => (
              <th key={h + i} className={cx("py-2 font-medium", i === 0 ? "text-start" : "text-end")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((r, ri) => (
            <tr key={ri}>
              {r.map((c, ci) => (
                <td key={ci} className={cx("py-2", ci === 0 ? "font-medium" : "text-end tabular-nums")}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
