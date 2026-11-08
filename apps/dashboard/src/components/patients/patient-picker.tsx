"use client";

import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useDeferredValue, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { Paginated, Patient, PatientRef } from "@/lib/types";
import { Input } from "../ui";

/** Search-as-you-type patient chooser used by booking and walk-in forms. */
export function PatientPicker({ value, onChange }: { value: PatientRef | null; onChange: (p: PatientRef | null) => void }) {
  const t = useTranslations();
  const [term, setTerm] = useState("");
  const q = useDeferredValue(term.trim());
  const { data } = useQuery({
    queryKey: ["patients", "pick", q],
    queryFn: () => apiFetch<Paginated<Patient>>(`/patients?per_page=8&q=${encodeURIComponent(q)}`),
    enabled: q.length >= 2,
  });

  if (value) {
    return (
      <div className="flex items-center justify-between rounded-lg border border-border bg-surface-muted px-3 py-2 text-sm">
        <span>
          <span className="font-medium">{value.full_name}</span>
          <span className="ms-2 text-muted" dir="ltr">
            {value.file_number} · {value.phone}
          </span>
        </span>
        <button type="button" className="text-xs text-primary underline" onClick={() => onChange(null)}>
          {t("common.edit")}
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute start-3 top-3 size-4 text-muted" />
      <Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder={t("patients.searchHint")} className="ps-9" autoFocus />
      {q.length >= 2 && data && (
        <ul className="absolute z-10 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-border bg-surface shadow-lg">
          {data.data.length === 0 && <li className="px-3 py-2 text-sm text-muted">{t("common.empty")}</li>}
          {data.data.map((p) => (
            <li key={p.id}>
              <button type="button" className="w-full px-3 py-2 text-start text-sm hover:bg-surface-muted" onClick={() => onChange(p)}>
                <span className="font-medium">{p.full_name}</span>
                <span className="ms-2 text-xs text-muted" dir="ltr">
                  {p.file_number} · {p.phone}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
