"use client";

import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Suspense, useEffect } from "react";
import { Logo } from "@/components/shell/logo";
import { Button, Spinner } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useRequireAuth } from "@/lib/session";
import type { Prescription } from "@/lib/types";

function PrintView() {
  const t = useTranslations();
  const { id } = useParams<{ id: string }>();
  const { user, locale } = useRequireAuth();
  const { data: rx } = useQuery({
    queryKey: ["prescription", id],
    queryFn: () => apiFetch<Prescription>(`/prescriptions/${id}`),
    enabled: !!user,
  });

  useEffect(() => {
    if (rx) setTimeout(() => window.print(), 300);
  }, [rx]);

  if (!rx || !rx.patient) return <Spinner />;

  return (
    <div className="mx-auto min-h-[210mm] w-[148mm] bg-white p-[10mm] text-[13px] text-black shadow print:shadow-none" dir="rtl">
      <header className="flex items-start justify-between border-b-2 border-[#02505f] pb-3">
        <Logo />
        <div className="text-end text-xs leading-5">
          <div className="text-sm font-bold">{rx.doctor.name}</div>
          <div>{rx.branch ? (locale === "ar" ? rx.branch.name_ar : rx.branch.name_en) : ""}</div>
        </div>
      </header>
      <section className="my-4 grid grid-cols-2 gap-1 text-xs">
        <div>
          <b>{t("appointments.patient")}:</b> {rx.patient.full_name}
        </div>
        <div className="text-end">
          <b>{t("appointments.date")}:</b> {formatDate(rx.created_at, locale)}
        </div>
        <div>
          <b>{t("patients.fileNumber")}:</b> {rx.patient.file_number}
        </div>
        <div className="text-end">{rx.patient.age != null && <><b>{t("patients.age")}:</b> {t("common.years", { count: rx.patient.age })}</>}</div>
      </section>
      <div className="mb-2 text-2xl font-bold text-[#02505f]" dir="ltr">
        R/
      </div>
      <ol className="space-y-3" dir="ltr">
        {rx.items.map((item, i) => (
          <li key={i} className="border-b border-dashed border-gray-300 pb-2">
            <div className="font-semibold">
              {i + 1}. {item.drug_name}
            </div>
            <div className="ps-4 text-[12px]" dir="rtl">
              {[item.dose, item.frequency, item.duration].filter(Boolean).join(" — ")}
              {item.instructions && <div className="text-gray-600">{item.instructions}</div>}
            </div>
          </li>
        ))}
      </ol>
      {rx.notes && <p className="mt-4 whitespace-pre-line text-xs">{rx.notes}</p>}
      <footer className="mt-10 flex justify-between text-[11px] text-gray-500">
        <span>{t("prescriptions.rx")} #{rx.id}</span>
        <span>____________________</span>
      </footer>
      <div className="no-print mt-6 flex justify-center">
        <Button onClick={() => window.print()}>
          <Printer className="size-4" />
          {t("common.print")}
        </Button>
      </div>
    </div>
  );
}

export function PrintPrescriptionView() {
  return (
    <main className="min-h-screen bg-surface-muted py-6 print:bg-white print:py-0">
      <style>{`@page { size: A5; margin: 0; }`}</style>
      <Suspense fallback={<Spinner />}>
        <PrintView />
      </Suspense>
    </main>
  );
}
