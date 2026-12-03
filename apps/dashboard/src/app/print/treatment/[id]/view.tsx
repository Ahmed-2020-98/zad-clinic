"use client";

import { useQuery } from "@tanstack/react-query";
import { useParams, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Suspense } from "react";
import { Letterhead } from "@/components/print/letterhead";
import { ToothLabel } from "@/components/print/tooth-label";
import { Spinner } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/format";
import { useRequireAuth } from "@/lib/session";
import type { TreatmentInvoice } from "@/lib/types";

/**
 * The treatment invoice on the center's paper, as the doctors write it by hand: what the patient needs
 * (planned) or what was done (done), one line per tooth with its price, then the total in figures and words.
 */
function PrintView() {
  const t = useTranslations("treatmentInvoice");
  const { id } = useParams<{ id: string }>();
  const kind = useSearchParams().get("kind") === "done" ? "done" : "planned";
  const { user, locale } = useRequireAuth();
  const { data } = useQuery({
    queryKey: ["treatment-invoice", id, kind],
    queryFn: () => apiFetch<TreatmentInvoice>(`/patients/${id}/treatment/invoice?kind=${kind}`),
    enabled: !!user,
  });

  if (!data) return <Spinner />;
  const name = (p: { name_ar: string; name_en: string }) => (locale === "ar" ? p.name_ar : p.name_en);

  return (
    <Letterhead
      ready
      doctor={data.doctor}
      branch={data.branch}
      patient={{ name: data.patient.full_name, age: data.patient.age }}
      date={formatDate(data.date, locale)}
    >
      <div className="flex items-baseline gap-4">
        <span className="font-serif text-3xl font-bold text-[#02505f] italic" dir="ltr">
          Rx
        </span>
        <h1 className="text-[14px] font-bold">{kind === "done" ? t("doneIntro") : t("plannedIntro")}</h1>
      </div>

      {data.items.length === 0 ? (
        <p className="mt-6 text-center text-gray-500">{t("empty")}</p>
      ) : (
        <ol className="mt-4 space-y-2.5">
          {data.items.map((item) => (
            <li key={item.id} className="flex items-baseline gap-3 border-b border-dashed border-gray-300 pb-2">
              <span className="font-bold">-</span>
              <span className="flex-1">
                <span className="font-semibold">{name(item.procedure)}</span>
                {item.tooth != null && (
                  <span className="ms-2">
                    <ToothLabel fdi={item.tooth} />
                  </span>
                )}
                {item.surfaces && <span className="ms-2 text-[11px] text-gray-600" dir="ltr">({item.surfaces})</span>}
                {item.arch && <span className="ms-2 text-[11px] text-gray-600">{t(`arch.${item.arch}`)}</span>}
              </span>
              <span className="shrink-0 font-bold tabular-nums">{formatMoney(item.price, locale)}</span>
            </li>
          ))}
        </ol>
      )}

      <div className="mt-5 border-t-2 border-black pt-2">
        <div className="flex items-baseline justify-between text-[15px] font-extrabold">
          <span>{t("total")}</span>
          <span className="tabular-nums">{formatMoney(data.total, locale)}</span>
        </div>
        <p className="mt-1.5 text-[13px] font-semibold">{data.total_words}</p>
      </div>

      {data.doctor && (
        <div className="mt-10 flex justify-end text-[12px]">
          <div className="text-center">
            <div className="mb-6">{t("signature")}</div>
            <div>{data.doctor.name}</div>
          </div>
        </div>
      )}
    </Letterhead>
  );
}

export function PrintTreatmentView() {
  return (
    <Suspense fallback={<Spinner />}>
      <PrintView />
    </Suspense>
  );
}
