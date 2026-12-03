"use client";

import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Suspense } from "react";
import { Letterhead } from "@/components/print/letterhead";
import { Spinner } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useRequireAuth } from "@/lib/session";
import type { Prescription } from "@/lib/types";

/** M-06: the prescription on the center's A5 pad, under the prescribing doctor's name and titles. */
function PrintView() {
  const t = useTranslations();
  const { id } = useParams<{ id: string }>();
  const { user, locale } = useRequireAuth();
  const { data: rx } = useQuery({
    queryKey: ["prescription", id],
    queryFn: () => apiFetch<Prescription>(`/prescriptions/${id}`),
    enabled: !!user,
  });

  if (!rx || !rx.patient) return <Spinner />;

  return (
    <Letterhead
      ready
      doctor={rx.doctor}
      branchId={rx.branch?.id}
      patient={{ name: rx.patient.full_name, age: rx.patient.age }}
      date={formatDate(rx.created_at, locale)}
    >
      <div className="mb-2 font-serif text-3xl font-bold text-[#02505f] italic" dir="ltr">
        Rx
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
      {rx.notes && <p className="mt-4 text-xs whitespace-pre-line">{rx.notes}</p>}
      <div className="mt-8 flex justify-between text-[11px] text-gray-500">
        <span>
          {t("prescriptions.rx")} #{rx.id}
        </span>
        <span>____________________</span>
      </div>
    </Letterhead>
  );
}

export function PrintPrescriptionView() {
  return (
    <Suspense fallback={<Spinner />}>
      <PrintView />
    </Suspense>
  );
}
