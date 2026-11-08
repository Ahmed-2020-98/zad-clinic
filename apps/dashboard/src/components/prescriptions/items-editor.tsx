"use client";

import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";
import type { Drug, PrescriptionItem } from "@/lib/types";
import { Button, Input } from "../ui";

export const emptyItem = (): PrescriptionItem => ({ drug_name: "", dose: "", frequency: "", duration: "", instructions: "" });

/** Drug rows shared by the prescription editor and the template editor. Picking a known drug fills its default dosage. */
export function ItemsEditor({ items, onChange, drugs }: { items: PrescriptionItem[]; onChange: (items: PrescriptionItem[]) => void; drugs: Drug[] }) {
  const t = useTranslations();
  const listId = useId();

  const update = (index: number, patch: Partial<PrescriptionItem>) => onChange(items.map((it, i) => (i === index ? { ...it, ...patch } : it)));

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
    <div className="flex flex-col gap-3">
      <datalist id={listId}>
        {drugs.map((d) => (
          <option key={d.id} value={d.name} />
        ))}
      </datalist>
      <ol className="flex flex-col gap-3">
        {items.map((item, i) => (
          <li key={i} className="grid gap-2 rounded-xl border border-border p-3 sm:grid-cols-12">
            <Input
              className="sm:col-span-12"
              list={listId}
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
            <button
              type="button"
              className="grid min-h-10 place-items-center rounded-lg text-danger hover:bg-danger-soft sm:col-span-1"
              onClick={() => onChange(items.filter((_, j) => j !== i))}
              aria-label={`${t("common.delete")} ${item.drug_name}`}
            >
              <Trash2 className="size-4" />
            </button>
          </li>
        ))}
      </ol>
      <Button type="button" variant="secondary" size="sm" className="self-start" onClick={() => onChange([...items, emptyItem()])}>
        <Plus className="size-4" />
        {t("prescriptions.addDrug")}
      </Button>
    </div>
  );
}
