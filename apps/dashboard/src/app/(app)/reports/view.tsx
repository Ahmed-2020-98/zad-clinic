"use client";

import { useQuery } from "@tanstack/react-query";
import { Download, Printer } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { ReportBody } from "@/components/reports/report-body";
import { Button, cx, Input, PageHeader, Spinner } from "@/components/ui";
import { apiFetch, apiHeaders } from "@/lib/api";
import { addDays, isoDate, isoMonth, nextMonthStart } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { ManagementReport } from "@/lib/types";

type Preset = "thisMonth" | "lastMonth" | "last3" | "thisYear";

function range(preset: Preset): [string, string] {
  const today = isoDate();
  const monthStart = `${isoMonth()}-01`;
  const lastMonthEnd = addDays(monthStart, -1);
  switch (preset) {
    case "thisMonth":
      return [monthStart, addDays(nextMonthStart(), -1)];
    case "lastMonth":
      return [`${lastMonthEnd.slice(0, 7)}-01`, lastMonthEnd];
    case "last3":
      return [addDays(today, -90), today];
    case "thisYear":
      return [`${today.slice(0, 4)}-01-01`, today];
  }
}

/** M-16: management report for a period, on screen, as Excel and as PDF. */
export function ReportsView() {
  const t = useTranslations("reports");
  const { branch, user } = useSession();
  const [preset, setPreset] = useState<Preset | null>("thisMonth");
  const [[from, to], setRange] = useState(range("thisMonth"));
  const both = (user?.branches.length ?? 0) > 1;
  const [scope, setScope] = useState<"current" | "all">(both ? "all" : "current");
  const [exporting, setExporting] = useState(false);
  const qs = `from=${from}&to=${to}&branch=${scope}`;

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["reports", branch?.id, qs],
    queryFn: () => apiFetch<ManagementReport>(`/reports/overview?${qs}`),
    placeholderData: (p) => p,
  });

  // A plain link would not carry the branch header, so download through fetch.
  async function exportExcel() {
    setExporting(true);
    try {
      const res = await fetch(`/api/reports/export?${qs}`, { credentials: "include", headers: apiHeaders() });
      if (!res.ok) throw new Error(String(res.status));
      const url = URL.createObjectURL(await res.blob());
      Object.assign(document.createElement("a"), { href: url, download: `zad-report-${from}-${to}.csv` }).click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error(t("title"));
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          <>
            <Button variant="secondary" onClick={exportExcel} loading={exporting}>
              <Download className="size-4" />
              {t("excel")}
            </Button>
            <Link href={`/print/reports?${qs}`} target="_blank" className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm hover:bg-surface-muted">
              <Printer className="size-4" />
              {t("pdf")}
            </Link>
          </>
        }
      >
        <p className="max-w-2xl text-sm text-muted">{t("intro")}</p>
      </PageHeader>

      <div className="mb-5 flex flex-wrap items-end gap-3">
        <div className="flex flex-wrap gap-1 rounded-lg border border-border bg-surface p-1" role="group">
          {(["thisMonth", "lastMonth", "last3", "thisYear"] as const).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={preset === p}
              onClick={() => {
                setPreset(p);
                setRange(range(p));
              }}
              className={cx("h-8 rounded-md px-3 text-sm", preset === p ? "bg-primary text-primary-foreground" : "hover:bg-surface-muted")}
            >
              {t(`presets.${p}`)}
            </button>
          ))}
        </div>
        <label className="flex flex-col gap-1 text-xs text-muted">
          {t("from")}
          <Input type="date" value={from} max={to} onChange={(e) => { if (e.target.value) { setPreset(null); setRange([e.target.value, to]); } }} className="w-40" dir="ltr" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          {t("to")}
          <Input type="date" value={to} min={from} onChange={(e) => { if (e.target.value) { setPreset(null); setRange([from, e.target.value]); } }} className="w-40" dir="ltr" />
        </label>
        {both && (
          <div className="flex gap-1 rounded-lg border border-border bg-surface p-1" role="group">
            {(["all", "current"] as const).map((s) => (
              <button key={s} type="button" aria-pressed={scope === s} onClick={() => setScope(s)} className={cx("h-8 rounded-md px-3 text-sm", scope === s ? "bg-primary text-primary-foreground" : "hover:bg-surface-muted")}>
                {t(`scope.${s}`)}
              </button>
            ))}
          </div>
        )}
      </div>

      {isLoading || !data ? <Spinner /> : <div className={cx("transition-opacity", isFetching && "opacity-70")}><ReportBody report={data} /></div>}
    </>
  );
}
