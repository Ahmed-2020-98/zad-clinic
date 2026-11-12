"use client";

import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { PrintSheet } from "@/components/billing/print-sheet";
import { ReportBody } from "@/components/reports/report-body";
import { Spinner } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { ManagementReport } from "@/lib/types";

/** The report on A4, printed straight away; "Save as PDF" in the print dialog gives the PDF. */
export function PrintReportView() {
  const t = useTranslations("reports");
  const { locale } = useSession();
  const params = useSearchParams();
  const qs = params.toString();
  const { data } = useQuery({ queryKey: ["reports", "print", qs], queryFn: () => apiFetch<ManagementReport>(`/reports/overview?${qs}`) });

  if (!data) return <Spinner />;
  const branches = data.branches.map((b) => (locale === "ar" ? b.name_ar : b.name_en)).join(" · ");

  return (
    <PrintSheet ready size="A4" branchName={branches}>
      <h1 className="mb-1 text-lg font-bold">{t("title")}</h1>
      <p className="mb-4 text-xs text-gray-600">
        {formatDate(data.period.from, locale)} – {formatDate(data.period.to, locale)} · {t("printedAt", { date: formatDateTime(new Date(), locale) })}
      </p>
      <ReportBody report={data} print />
    </PrintSheet>
  );
}
