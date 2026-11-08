"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import type { Drug, Prescription, PrescriptionItem, PrescriptionTemplate } from "@/lib/types";
import { Button, Field, Select, Textarea } from "../ui";
import { emptyItem, ItemsEditor } from "./items-editor";


export function PrescriptionEditor({ patientId, visitId, onIssued }: { patientId: number; visitId?: number; onIssued: (p: Prescription) => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [items, setItems] = useState<PrescriptionItem[]>([emptyItem()]);
  const [notes, setNotes] = useState("");
  const { data: drugs = [] } = useQuery({ queryKey: ["drugs"], queryFn: () => apiFetch<Drug[]>("/drugs"), staleTime: 5 * 60_000 });
  const { data: templates = [] } = useQuery({
    queryKey: ["prescription-templates"],
    queryFn: () => apiFetch<PrescriptionTemplate[]>("/prescription-templates"),
    staleTime: 5 * 60_000,
  });

  const issue = useMutation({
    mutationFn: () =>
      apiFetch<Prescription>(`/patients/${patientId}/prescriptions`, {
        method: "POST",
        body: JSON.stringify({ visit_id: visitId ?? null, notes: notes || null, items: items.filter((i) => i.drug_name.trim()) }),
      }),
    onSuccess: (p) => {
      queryClient.invalidateQueries({ queryKey: ["prescriptions", patientId] });
      toast.success(t("common.saved"));
      onIssued(p);
    },
    onError: () => toast.error(t("common.error")),
  });

  return (
    <div className="flex flex-col gap-4">
      {templates.length > 0 && (
        <Field label={t("prescriptions.applyTemplate")}>
          <Select
            defaultValue=""
            onChange={(e) => {
              const tpl = templates.find((x) => x.id === Number(e.target.value));
              if (tpl) setItems(tpl.items.map((i) => ({ ...i })));
            }}
          >
            <option value="">—</option>
            {templates.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.name}
              </option>
            ))}
          </Select>
        </Field>
      )}

      <ItemsEditor items={items} onChange={setItems} drugs={drugs} />
      <Field label={t("patients.notes")}>
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      <div className="flex justify-end">
        <Button onClick={() => issue.mutate()} loading={issue.isPending} disabled={!items.some((i) => i.drug_name.trim())}>
          {t("prescriptions.issue")}
        </Button>
      </div>
    </div>
  );
}
