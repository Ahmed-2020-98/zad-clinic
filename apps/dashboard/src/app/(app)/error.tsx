"use client"; // Error boundaries must be Client Components

import { RotateCcw, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { ReportDialog } from "@/components/support/report-dialog";
import { Button, Card } from "@/components/ui";
import { apiFetch } from "@/lib/api";

/** P9: a screen that crashes keeps the menu, logs the error to the System screen and offers a report. */
export default function ScreenError({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("errorPage");
  const [reporting, setReporting] = useState(false);
  const e = useMemo(() => (error instanceof Error ? error : new Error(String(error))), [error]);

  useEffect(() => {
    console.error(e);
    // The first stack frame says where; bundle hashes change per build, so keep only the file name and line.
    const frame = e.stack?.split("\n").find((l) => l.includes("/_next/") || l.includes("at "))?.trim() ?? null;
    apiFetch("/client-errors", {
      method: "POST",
      body: JSON.stringify({ type: e.name, message: e.message.slice(0, 2000), location: frame?.slice(0, 500), url: window.location.pathname }),
    }).catch(() => {});
  }, [e]);

  return (
    <Card className="mx-auto mt-10 flex max-w-lg flex-col items-center gap-4 p-8 text-center">
      <TriangleAlert className="size-10 text-warning" aria-hidden />
      <h1 className="text-lg font-semibold">{t("title")}</h1>
      <p className="text-sm text-muted">{t("body")}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={() => retry()}>
          <RotateCcw className="size-4" />
          {t("retry")}
        </Button>
        <Button variant="secondary" onClick={() => setReporting(true)}>
          {t("report")}
        </Button>
      </div>
      <ReportDialog open={reporting} onClose={() => setReporting(false)} defaultMessage={`\n\n— ${e.message}`} />
    </Card>
  );
}
