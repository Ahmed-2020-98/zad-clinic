"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import type { Drug, Prescription, PrescriptionItem, PrescriptionTemplate } from "@/lib/types";
import { Button, Field, Input, Select, Textarea } from "../ui";

const emptyItem = (): PrescriptionItem => ({ drug_name: "", dose: "", frequency: "", duration: "", instructions: "" });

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

  const update = (index: number, patch: Partial<PrescriptionItem>) => setItems((list) => list.map((it, i) => (i === index ? { ...it, ...patch } : it)));

  function pickDrug(index: number, name: string) {
    const drug = drugs.find((d) => d.name === name);
    update(
      index,
      drug
        ? { drug_id: drug.id, drug_name: drug.name, dose: drug.default_dose, frequency: drug.default_frequency, duration: drug.default_duration, instructions: drug.default_instructions }
        : { drug_id: null, drug_name: name },
    );
  }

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

      <datalist id="drug-list">
        {drugs.map((d) => (
          <option key={d.id} value={d.name} />
        ))}
      </datalist>

      <ol className="flex flex-col gap-3">
        {items.map((item, i) => (
          <li key={i} className="grid gap-2 rounded-xl border border-border p-3 sm:grid-cols-12">
            <Input
              className="sm:col-span-12"
              list="drug-list"
              placeholder={t("prescriptions.drug")}
              value={item.drug_name}
              onChange={(e) => pickDrug(i, e.target.value)}
              dir="ltr"
              aria-label={t("prescriptions.drug")}
            />
            <Input className="sm:col-span-3" placeholder={t("prescriptions.dose")} value={item.dose ?? ""} onChange={(e) => update(i, { dose: e.target.value })} aria-label={t("prescriptions.dose")} />
            <Input className="sm:col-span-3" placeholder={t("prescriptions.frequency")} value={item.frequency ?? ""} onChange={(e) => update(i, { frequency: e.target.value })} aria-label={t("prescriptions.frequency")} />
            <Input className="sm:col-span-2" placeholder={t("prescriptions.duration")} value={item.duration ?? ""} onChange={(e) => update(i, { duration: e.target.value })} aria-label={t("prescriptions.duration")} />
            <Input className="sm:col-span-3" placeholder={t("prescriptions.instructions")} value={item.instructions ?? ""} onChange={(e) => update(i, { instructions: e.target.value })} aria-label={t("prescriptions.instructions")} />
            <button type="button" className="grid place-items-center rounded-lg text-danger hover:bg-danger-soft sm:col-span-1" onClick={() => setItems((l) => l.filter((_, j) => j !== i))} aria-label="remove">
              <Trash2 className="size-4" />
            </button>
          </li>
        ))}
      </ol>
      <Button type="button" variant="secondary" size="sm" className="self-start" onClick={() => setItems((l) => [...l, emptyItem()])}>
        <Plus className="size-4" />
        {t("prescriptions.addDrug")}
      </Button>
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
