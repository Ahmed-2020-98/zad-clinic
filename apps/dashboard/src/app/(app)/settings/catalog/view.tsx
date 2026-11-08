"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { emptyItem, ItemsEditor } from "@/components/prescriptions/items-editor";
import { Badge, Button, Card, Dialog, Field, Input, PageHeader, Spinner, Tabs } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { fieldErrors } from "@/lib/hooks";
import type { Drug, PrescriptionItem, PrescriptionTemplate } from "@/lib/types";

export function CatalogView() {
  const t = useTranslations();
  const [tab, setTab] = useState<"drugs" | "templates">("drugs");

  return (
    <>
      <PageHeader title={t("settings.tabs.catalog")} />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "drugs", label: t("settings.catalog.drugs") },
          { id: "templates", label: t("settings.catalog.templates") },
        ]}
      />
      {tab === "drugs" ? <Drugs /> : <Templates />}
    </>
  );
}

function useInvalidateCatalog() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: ["drugs"] });
    queryClient.invalidateQueries({ queryKey: ["prescription-templates"] });
  };
}

function Drugs() {
  const t = useTranslations();
  const invalidate = useInvalidateCatalog();
  const [editing, setEditing] = useState<Drug | "new" | null>(null);
  const { data: drugs, isLoading } = useQuery({ queryKey: ["drugs", "all"], queryFn: () => apiFetch<Drug[]>("/drugs/all") });

  const toggle = useMutation({
    mutationFn: (d: Drug) => apiFetch(`/drugs/${d.id}`, { method: "PATCH", body: JSON.stringify({ is_active: !d.is_active }) }),
    onSuccess: invalidate,
  });

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button size="sm" onClick={() => setEditing("new")}>
          <Plus className="size-4" />
          {t("settings.catalog.newDrug")}
        </Button>
      </div>
      <Card className="overflow-x-auto">
        {isLoading ? (
          <Spinner />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                <th className="px-4 py-3 text-start font-medium">{t("prescriptions.drug")}</th>
                <th className="px-4 py-3 text-start font-medium">{t("prescriptions.dose")}</th>
                <th className="px-4 py-3 text-start font-medium">{t("prescriptions.frequency")}</th>
                <th className="px-4 py-3 text-start font-medium">{t("prescriptions.duration")}</th>
                <th className="px-4 py-3 text-start font-medium">{t("settings.users.status")}</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {drugs?.map((d) => (
                <tr key={d.id} className={d.is_active ? undefined : "opacity-60"}>
                  <td className="px-4 py-3 font-medium" dir="ltr">
                    <span className="block text-end rtl:text-start">{d.name}</span>
                  </td>
                  <td className="px-4 py-3">{d.default_dose ?? "—"}</td>
                  <td className="px-4 py-3">{d.default_frequency ?? "—"}</td>
                  <td className="px-4 py-3">{d.default_duration ?? "—"}</td>
                  <td className="px-4 py-3">
                    <button type="button" onClick={() => toggle.mutate(d)} className="rounded-full" aria-pressed={d.is_active}>
                      <Badge tone={d.is_active ? "success" : "neutral"}>{d.is_active ? t("common.active") : t("common.inactive")}</Badge>
                    </button>
                  </td>
                  <td className="px-4 py-3 text-end">
                    <Button size="sm" variant="ghost" onClick={() => setEditing(d)} aria-label={`${t("common.edit")} ${d.name}`}>
                      <Pencil className="size-4" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <Dialog open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? t("settings.catalog.newDrug") : t("common.edit")}>
        {editing && <DrugForm drug={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
      </Dialog>
    </>
  );
}

function DrugForm({ drug, onDone }: { drug: Drug | null; onDone: () => void }) {
  const t = useTranslations();
  const invalidate = useInvalidateCatalog();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => apiFetch(drug ? `/drugs/${drug.id}` : "/drugs", { method: drug ? "PATCH" : "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      invalidate();
      toast.success(t("common.saved"));
      onDone();
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const value = (k: string) => (String(f.get(k) ?? "").trim() || null);
    save.mutate({
      name: value("name"),
      form: value("form"),
      default_dose: value("default_dose"),
      default_frequency: value("default_frequency"),
      default_duration: value("default_duration"),
      default_instructions: value("default_instructions"),
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field label={t("prescriptions.drug")} error={errors.name} className="sm:col-span-2">
        <Input name="name" defaultValue={drug?.name} required autoFocus dir="ltr" placeholder="Amoxicillin 500mg" />
      </Field>
      <Field label={t("settings.catalog.form")}>
        <Input name="form" defaultValue={drug?.form ?? ""} dir="ltr" placeholder="tablet / capsule / mouthwash" />
      </Field>
      <Field label={t("prescriptions.dose")}>
        <Input name="default_dose" defaultValue={drug?.default_dose ?? ""} />
      </Field>
      <Field label={t("prescriptions.frequency")}>
        <Input name="default_frequency" defaultValue={drug?.default_frequency ?? ""} />
      </Field>
      <Field label={t("prescriptions.duration")}>
        <Input name="default_duration" defaultValue={drug?.default_duration ?? ""} />
      </Field>
      <Field label={t("prescriptions.instructions")} className="sm:col-span-2">
        <Input name="default_instructions" defaultValue={drug?.default_instructions ?? ""} />
      </Field>
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" loading={save.isPending}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}

function Templates() {
  const t = useTranslations();
  const invalidate = useInvalidateCatalog();
  const [editing, setEditing] = useState<PrescriptionTemplate | "new" | null>(null);
  const { data: templates, isLoading } = useQuery({ queryKey: ["prescription-templates"], queryFn: () => apiFetch<PrescriptionTemplate[]>("/prescription-templates") });

  const remove = useMutation({
    mutationFn: (id: number) => apiFetch(`/prescription-templates/${id}`, { method: "DELETE" }),
    onSuccess: invalidate,
  });

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button size="sm" onClick={() => setEditing("new")}>
          <Plus className="size-4" />
          {t("settings.catalog.newTemplate")}
        </Button>
      </div>
      {isLoading ? (
        <Spinner />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {templates?.map((tpl) => (
            <Card key={tpl.id} className="p-4 text-sm">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="font-semibold">{tpl.name}</h3>
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(tpl)} aria-label={`${t("common.edit")} ${tpl.name}`}>
                    <Pencil className="size-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-danger"
                    onClick={() => window.confirm(t("settings.catalog.deleteTemplateConfirm", { name: tpl.name })) && remove.mutate(tpl.id)}
                    aria-label={`${t("common.delete")} ${tpl.name}`}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
              <ul className="list-inside list-decimal space-y-1 text-muted" dir="ltr">
                {tpl.items.map((i, idx) => (
                  <li key={idx}>{i.drug_name}</li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
      <Dialog open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? t("settings.catalog.newTemplate") : t("common.edit")} wide>
        {editing && <TemplateForm template={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
      </Dialog>
    </>
  );
}

function TemplateForm({ template, onDone }: { template: PrescriptionTemplate | null; onDone: () => void }) {
  const t = useTranslations();
  const invalidate = useInvalidateCatalog();
  const [name, setName] = useState(template?.name ?? "");
  const [items, setItems] = useState<PrescriptionItem[]>(template?.items.map((i) => ({ ...i })) ?? [emptyItem()]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { data: drugs = [] } = useQuery({ queryKey: ["drugs"], queryFn: () => apiFetch<Drug[]>("/drugs") });

  const save = useMutation({
    mutationFn: () =>
      apiFetch(template ? `/prescription-templates/${template.id}` : "/prescription-templates", {
        method: template ? "PATCH" : "POST",
        body: JSON.stringify({ name: name.trim(), items: items.filter((i) => i.drug_name.trim()) }),
      }),
    onSuccess: () => {
      invalidate();
      toast.success(t("common.saved"));
      onDone();
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
      className="flex flex-col gap-4"
    >
      <Field label={t("settings.catalog.templateName")} error={errors.name}>
        <Input value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
      </Field>
      <ItemsEditor items={items} onChange={setItems} drugs={drugs} />
      {errors.items && <p className="text-sm text-danger">{errors.items}</p>}
      <div className="flex justify-end">
        <Button type="submit" loading={save.isPending} disabled={!name.trim() || !items.some((i) => i.drug_name.trim())}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}
