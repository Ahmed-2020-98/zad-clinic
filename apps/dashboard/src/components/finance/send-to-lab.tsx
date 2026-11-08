"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { formatMoney, isoDate, toPiasters } from "@/lib/format";
import { fieldErrors } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { Lab, TreatmentItem } from "@/lib/types";
import { Button, Dialog, Field, Input, Select } from "../ui";

/** M-10 from the treatment plan: the lab cost defaults to the lab's price for this procedure. */
export function SendToLabDialog({ item, onClose }: { item: TreatmentItem | null; onClose: () => void }) {
  const t = useTranslations();
  return (
    <Dialog open={!!item} onClose={onClose} title={t("labs.send")}>
      {item && <SendForm item={item} onDone={onClose} />}
    </Dialog>
  );
}

function SendForm({ item, onDone }: { item: TreatmentItem; onDone: () => void }) {
  const t = useTranslations();
  const { locale } = useSession();
  const queryClient = useQueryClient();
  const { data: labs = [] } = useQuery({ queryKey: ["labs"], queryFn: () => apiFetch<Lab[]>("/labs") });
  const active = labs.filter((l) => l.is_active);
  const [labId, setLabId] = useState<number | "">("");
  const lab = active.find((l) => l.id === labId) ?? active[0];
  const listPrice = lab?.prices.find((p) => p.procedure_id === item.procedure_id)?.price;
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: (body: object) => apiFetch(`/patients/${item.patient_id}/lab-cases`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["lab-cases"] });
      toast.success(t("common.saved"));
      onDone();
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const typed = toPiasters(f.get("cost"));
    save.mutate({
      lab_id: lab?.id,
      treatment_item_id: item.id,
      cost: typed ?? listPrice ?? null,
      due_on: f.get("due_on") || null,
      shade: f.get("shade") || null,
      notes: f.get("notes") || null,
    });
  }

  const inAWeek = new Date();
  inAWeek.setDate(inAWeek.getDate() + 7);

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <p className="text-sm sm:col-span-2">
        <strong>{locale === "ar" ? item.procedure.name_ar : item.procedure.name_en}</strong>
        {item.tooth && ` (${item.tooth})`}
      </p>
      <Field label={t("labs.lab")} error={errors.lab_id}>
        <Select value={lab?.id ?? ""} onChange={(e) => setLabId(Number(e.target.value))} required>
          {active.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("labs.cost")} error={errors.cost} hint={t("labs.costHint")}>
        <Input
          key={lab?.id}
          name="cost"
          inputMode="decimal"
          dir="ltr"
          defaultValue={listPrice !== undefined ? String(listPrice / 100) : ""}
          placeholder={listPrice !== undefined ? formatMoney(listPrice, locale) : ""}
          required={listPrice === undefined}
        />
      </Field>
      <Field label={t("labs.dueOn")}>
        <Input name="due_on" type="date" min={isoDate()} defaultValue={isoDate(inAWeek)} dir="ltr" />
      </Field>
      <Field label={t("labs.shade")}>
        <Input name="shade" dir="ltr" placeholder="A2" />
      </Field>
      <Field label={t("billing.notes")} className="sm:col-span-2">
        <Input name="notes" />
      </Field>
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" loading={save.isPending} disabled={!lab}>
          {t("labs.send")}
        </Button>
      </div>
    </form>
  );
}
