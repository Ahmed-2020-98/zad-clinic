"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Badge, Button, Card, Field, Input, PageHeader, Spinner } from "@/components/ui";
import { apiFetch, ApiError } from "@/lib/api";
import { fieldErrors } from "@/lib/hooks";
import type { BranchSettings } from "@/lib/types";

export function BranchesView() {
  const t = useTranslations();
  const { data: branches, isLoading } = useQuery({ queryKey: ["settings", "branches"], queryFn: () => apiFetch<BranchSettings[]>("/settings/branches") });

  return (
    <>
      <PageHeader title={t("settings.tabs.branches")} />
      {isLoading ? <Spinner /> : <div className="grid gap-6 xl:grid-cols-2">{branches?.map((b) => <BranchCard key={b.id} branch={b} />)}</div>}
    </>
  );
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: ["settings", "branches"] });
    // Branch names and clinics also feed the sidebar switcher and booking forms.
    queryClient.invalidateQueries({ queryKey: ["me"] });
  };
}

function BranchCard({ branch }: { branch: BranchSettings }) {
  const t = useTranslations();
  const refresh = useRefresh();
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => apiFetch(`/settings/branches/${branch.id}`, { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: () => {
      setErrors({});
      refresh();
      toast.success(t("common.saved"));
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    save.mutate({
      name_ar: f.get("name_ar"),
      name_en: f.get("name_en"),
      address: f.get("address") || null,
      phone: f.get("phone") || null,
      whatsapp: f.get("whatsapp") || null,
      maps_url: f.get("maps_url") || null,
      review_url: f.get("review_url") || null,
    });
  }

  return (
    <Card className="p-5">
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <div className="flex items-center gap-2 sm:col-span-2">
          <Badge tone="primary">{branch.code}</Badge>
          <h2 className="font-semibold">{branch.name_ar}</h2>
        </div>
        <Field label={t("settings.branches.nameAr")} error={errors.name_ar}>
          <Input name="name_ar" defaultValue={branch.name_ar} required />
        </Field>
        <Field label={t("settings.branches.nameEn")} error={errors.name_en}>
          <Input name="name_en" defaultValue={branch.name_en} required dir="ltr" />
        </Field>
        <Field label={t("settings.branches.address")} error={errors.address} className="sm:col-span-2">
          <Input name="address" defaultValue={branch.address ?? ""} />
        </Field>
        <Field label={t("settings.branches.phone")} error={errors.phone}>
          <Input name="phone" defaultValue={branch.phone ?? ""} inputMode="tel" dir="ltr" />
        </Field>
        <Field label={t("settings.branches.whatsapp")} error={errors.whatsapp}>
          <Input name="whatsapp" defaultValue={branch.whatsapp ?? ""} inputMode="tel" dir="ltr" />
        </Field>
        <Field label={t("settings.branches.maps")} error={errors.maps_url}>
          <Input name="maps_url" type="url" defaultValue={branch.maps_url ?? ""} dir="ltr" placeholder="https://maps.app.goo.gl/…" />
        </Field>
        <Field label={t("settings.branches.review")} error={errors.review_url} hint={t("settings.branches.reviewHint")} className="sm:col-span-2">
          <Input name="review_url" type="url" defaultValue={branch.review_url ?? ""} dir="ltr" placeholder="https://g.page/r/…/review" />
        </Field>
        <div className="flex justify-end sm:col-span-2">
          <Button type="submit" loading={save.isPending}>
            {t("common.save")}
          </Button>
        </div>
      </form>

      <div className="mt-6 border-t border-border pt-5">
        <h3 className="mb-3 text-sm font-semibold">{t("settings.branches.clinics")}</h3>
        <ul className="flex flex-col gap-2">
          {branch.clinics.map((c) => (
            <ClinicRow key={c.id} clinic={c} />
          ))}
        </ul>
        <AddClinic branchId={branch.id} />
      </div>
    </Card>
  );
}

function ClinicRow({ clinic }: { clinic: BranchSettings["clinics"][number] }) {
  const t = useTranslations();
  const refresh = useRefresh();
  const [name, setName] = useState(clinic.name);
  const update = useMutation({
    mutationFn: (body: Record<string, unknown>) => apiFetch(`/settings/clinics/${clinic.id}`, { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: () => {
      refresh();
      toast.success(t("common.saved"));
    },
    onError: (e) => toast.error(fieldErrors(e).name ?? (e instanceof ApiError ? e.message : t("common.error"))),
  });

  return (
    <li className="flex items-center gap-2">
      <Input value={name} onChange={(e) => setName(e.target.value)} className="h-9" aria-label={t("settings.branches.clinicName")} />
      <Button size="sm" variant="secondary" disabled={name.trim() === clinic.name || !name.trim()} onClick={() => update.mutate({ name: name.trim() })}>
        {t("settings.branches.rename")}
      </Button>
      <label className="flex shrink-0 items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={clinic.is_active}
          onChange={(e) => update.mutate({ is_active: e.target.checked })}
          className="size-4 accent-[var(--primary)]"
        />
        {t("common.active")}
      </label>
    </li>
  );
}

function AddClinic({ branchId }: { branchId: number }) {
  const t = useTranslations();
  const refresh = useRefresh();
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const add = useMutation({
    mutationFn: () => apiFetch(`/settings/branches/${branchId}/clinics`, { method: "POST", body: JSON.stringify({ name: name.trim() }) }),
    onSuccess: () => {
      setName("");
      setError(undefined);
      refresh();
    },
    onError: (e) => setError(fieldErrors(e).name),
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) add.mutate();
      }}
      className="mt-3 flex items-start gap-2"
    >
      <Field label={<span className="sr-only">{t("settings.branches.clinicName")}</span>} error={error} className="flex-1">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("settings.branches.clinicName")} className="h-9" />
      </Field>
      <Button size="sm" type="submit" loading={add.isPending} className="h-9">
        <Plus className="size-4" />
        {t("settings.branches.addClinic")}
      </Button>
    </form>
  );
}
