"use client";

import { Printer } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, type ReactNode } from "react";
import { Logo } from "../shell/logo";
import { Button } from "../ui";

/** A5/A4 print frame with the center header; prints automatically once content is ready. */
export function PrintSheet({ ready, size = "A5", branchName, children }: { ready: boolean; size?: "A5" | "A4"; branchName?: string; children: ReactNode }) {
  const t = useTranslations();
  useEffect(() => {
    if (ready) {
      const id = setTimeout(() => window.print(), 300);
      return () => clearTimeout(id);
    }
  }, [ready]);

  return (
    <main className="min-h-screen bg-surface-muted py-6 print:bg-white print:py-0">
      <style>{`@page { size: ${size}; margin: 0; }`}</style>
      <div className={`mx-auto bg-white p-[10mm] text-[13px] text-black shadow print:shadow-none ${size === "A5" ? "min-h-[210mm] w-[148mm]" : "min-h-[297mm] w-[210mm]"}`} dir="rtl">
        <header className="mb-4 flex items-start justify-between border-b-2 border-[#02505f] pb-3">
          <Logo />
          {branchName && <div className="text-end text-xs">{branchName}</div>}
        </header>
        {children}
        <div className="no-print mt-6 flex justify-center">
          <Button onClick={() => window.print()}>
            <Printer className="size-4" />
            {t("common.print")}
          </Button>
        </div>
      </div>
    </main>
  );
}
