"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FlaskConical, Pencil, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Badge, Button, Card, Dialog, Field, Input, PageHeader, Select, Spinner } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { formatMoney, toPiasters } from "@/lib/format";
import { fieldErrors } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { Procedure } from "@/lib/types";

const CATEGORIES = ["diagnostic", "preventive", "restorative", "endodontic", "prosthodontic", "surgery", "periodontic", "orthodontic", "cosmetic", "pediatric", "other"];
const SCOPES = ["tooth", "surface", "arch", "mouth"];

/** M-04 catalogue with prices (owner/admin). */
export function ProceduresView() {
  const t = useTranslations();
  const { locale } = useSession();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Procedure | "new" | null>(null);
  const { data: procedures, isLoading } = useQuery({ queryKey: ["procedures", "all"], queryFn: () => apiFetch<Procedure[]>("/procedures/all") });

  const toggle = useMutation({
    mutationFn: (p: Procedure) => apiFetch(`/procedures/${p.id}`, { method: "PATCH", body: JSON.stringify({ is_active: !p.is_active }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["procedures"] }),
  });

  return (
    <>
      <PageHeader
        title={t("settings.tabs.procedures")}
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus className="size-4" />
            {t("settings.procedures.new")}
          </Button>
        }
      >
        <p className="mt-1 text-sm text-muted">{t("settings.procedures.priceHint")}</p>
      </PageHeader>
      <Card className="overflow-x-auto">
        {isLoading ? (
          <Spinner />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                <th className="px-4 py-3 text-start font-medium">{t("treatment.procedure")}</th>
                <th className="px-4 py-3 text-start font-medium">{t("settings.procedures.category")}</th>
                <th className="px-4 py-3 text-start font-medium">{t("settings.procedures.scope")}</th>
                <th className="px-4 py-3 text-start font-medium">{t("settings.procedures.price")}</th>
                <th className="px-4 py-3 text-start font-medium">{t("settings.users.status")}</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {procedures?.map((p) => (
                <tr key={p.id} className={p.is_active ? undefined : "opacity-60"}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 font-medium">
                      {locale === "ar" ? p.name_ar : p.name_en}
                      {p.requires_lab && <FlaskConical className="size-3.5 text-muted" aria-label={t("settings.procedures.requiresLab")} />}
                    </div>
                    <div className="text-xs text-muted">{locale === "ar" ? p.name_en : p.name_ar}</div>
                  </td>
                  <td className="px-4 py-3">{t(`treatment.categories.${p.category}`)}</td>
                  <td className="px-4 py-3 text-muted">{t(`treatment.scopes.${p.scope}`)}</td>
                  <td className="px-4 py-3 font-semibold tabular-nums">{formatMoney(p.price, locale)}</td>
                  <td className="px-4 py-3">
                    <button type="button" onClick={() => toggle.mutate(p)} aria-pressed={p.is_active} className="rounded-full">
                      <Badge tone={p.is_active ? "success" : "neutral"}>{p.is_active ? t("common.active") : t("common.inactive")}</Badge>
                    </button>
                  </td>
                  <td className="px-4 py-3 text-end">
                    <Button size="sm" variant="ghost" onClick={() => setEditing(p)} aria-label={`${t("common.edit")} ${p.name_ar}`}>
                      <Pencil className="size-4" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <Dialog open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? t("settings.procedures.new") : t("common.edit")}>
        {editing && <ProcedureForm procedure={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
      </Dialog>
    </>
  );
}

function ProcedureForm({ procedure, onDone }: { procedure: Procedure | null; onDone: () => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: (body: object) => apiFetch(procedure ? `/procedures/${procedure.id}` : "/procedures", { method: procedure ? "PATCH" : "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["procedures"] });
      toast.success(t("common.saved"));
      onDone();
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const price = f.get("price") === "0" ? 0 : toPiasters(f.get("price"));
    if (price === null) return setErrors({ price: t("settings.procedures.price") });
    save.mutate({
      name_ar: f.get("name_ar"),
      name_en: f.get("name_en"),
      category: f.get("category"),
      scope: f.get("scope"),
      price,
      requires_lab: f.get("requires_lab") === "on",
      is_implant: f.get("is_implant") === "on",
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field label={t("settings.procedures.nameAr")} error={errors.name_ar}>
        <Input name="name_ar" defaultValue={procedure?.name_ar} required autoFocus />
      </Field>
      <Field label={t("settings.procedures.nameEn")} error={errors.name_en}>
        <Input name="name_en" defaultValue={procedure?.name_en} required dir="ltr" />
      </Field>
      <Field label={t("settings.procedures.category")}>
        <Select name="category" defaultValue={procedure?.category ?? "restorative"}>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {t(`treatment.categories.${c}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("settings.procedures.scope")}>
        <Select name="scope" defaultValue={procedure?.scope ?? "tooth"}>
          {SCOPES.map((s) => (
            <option key={s} value={s}>
              {t(`treatment.scopes.${s}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("settings.procedures.price")} error={errors.price}>
        <Input name="price" inputMode="decimal" required defaultValue={procedure ? String(procedure.price / 100) : ""} dir="ltr" />
      </Field>
      <label className="flex items-center gap-2 self-end pb-2.5 text-sm">
        <input type="checkbox" name="requires_lab" defaultChecked={procedure?.requires_lab} className="size-4 accent-[var(--primary)]" />
        {t("settings.procedures.requiresLab")}
      </label>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="is_implant" defaultChecked={procedure?.is_implant} className="size-4 accent-[var(--primary)]" />
        {t("settings.procedures.isImplant")}
        <span className="text-xs text-muted">{t("settings.procedures.isImplantHint")}</span>
      </label>
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" loading={save.isPending}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}
