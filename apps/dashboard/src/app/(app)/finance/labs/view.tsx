"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FlaskConical, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Badge, Button, Card, cx, Dialog, EmptyState, Field, Input, PageHeader, Select, Spinner, Tabs } from "@/components/ui";
import { apiFetch, ApiError } from "@/lib/api";
import { formatDate, formatMoney, toPiasters } from "@/lib/format";
import { fieldErrors } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { Lab, LabCase, LabCaseStatus, Procedure } from "@/lib/types";

const TONE = { sent: "warning", received: "primary", delivered: "success", cancelled: "neutral" } as const;
const NEXT: Record<LabCaseStatus, LabCaseStatus | null> = { sent: "received", received: "delivered", delivered: null, cancelled: null };

export function LabsView() {
  const t = useTranslations();
  const { can } = useSession();
  const [tab, setTab] = useState<"cases" | "labs">("cases");

  return (
    <>
      <PageHeader title={t("finance.tabs.labs")} />
      {can("labs.manage") && (
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "cases", label: t("labs.cases") },
            { id: "labs", label: t("labs.labs") },
          ]}
        />
      )}
      {tab === "cases" ? <Cases /> : <LabsList />}
    </>
  );
}

/** M-10 board: cases of the branch, open first, overdue highlighted. */
function Cases() {
  const t = useTranslations();
  const { can, locale, branch } = useSession();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<"open" | "all">("open");
  const { data: cases, isLoading } = useQuery({
    queryKey: ["lab-cases", branch?.id, filter],
    queryFn: () => apiFetch<LabCase[]>(`/lab-cases${filter === "open" ? "?status=sent,received" : ""}`),
  });

  const move = useMutation({
    mutationFn: ({ id, status }: { id: number; status: LabCaseStatus }) => apiFetch(`/lab-cases/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["lab-cases"] }),
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t("common.error")),
  });

  return (
    <>
      <div role="radiogroup" className="mb-4 inline-flex rounded-lg border border-border p-0.5 text-sm">
        {(["open", "all"] as const).map((f) => (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={filter === f}
            onClick={() => setFilter(f)}
            className={cx("rounded-md px-3 py-1.5", filter === f ? "bg-primary text-primary-foreground" : "text-muted hover:text-foreground")}
          >
            {t(`labs.filters.${f}`)}
          </button>
        ))}
      </div>
      <Card className="overflow-x-auto">
        {isLoading ? (
          <Spinner />
        ) : !cases?.length ? (
          <EmptyState icon={<FlaskConical className="size-8" />}>{t("labs.none")}</EmptyState>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                {["description", "lab", "doctor", "sentOn", "dueOn", "cost"].map((k) => (
                  <th key={k} className="px-4 py-3 text-start font-medium">
                    {t(`labs.${k}`)}
                  </th>
                ))}
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {cases.map((c) => {
                const next = NEXT[c.status];
                return (
                  <tr key={c.id} className={c.overdue ? "bg-danger-soft/60" : undefined}>
                    <td className="px-4 py-3">
                      <div className="font-medium">{c.description}</div>
                      <Link href={`/patients/${c.patient.id}`} className="text-xs text-muted hover:underline">
                        {c.patient.full_name} · {c.patient.file_number}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{c.lab.name}</td>
                    <td className="px-4 py-3 text-muted">{c.doctor.name}</td>
                    <td className="px-4 py-3">{formatDate(c.sent_on, locale)}</td>
                    <td className={cx("px-4 py-3", c.overdue && "font-semibold text-danger")}>
                      {formatDate(c.due_on, locale)}
                      {c.overdue && <div className="text-xs">{t("labs.overdue")}</div>}
                    </td>
                    <td className="px-4 py-3 tabular-nums">{formatMoney(c.cost, locale)}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <Badge tone={TONE[c.status]}>{t(`labs.status.${c.status}`)}</Badge>
                        {next && can("labs.manage") && (
                          <Button size="sm" variant="secondary" onClick={() => move.mutate({ id: c.id, status: next })} loading={move.isPending && move.variables?.id === c.id}>
                            {t(`labs.${next}`)}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}

function LabsList() {
  const t = useTranslations();
  const { locale } = useSession();
  const [editing, setEditing] = useState<Lab | "new" | null>(null);
  const [pricing, setPricing] = useState<Lab | null>(null);
  const { data: labs, isLoading } = useQuery({ queryKey: ["labs"], queryFn: () => apiFetch<Lab[]>("/labs") });

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button size="sm" onClick={() => setEditing("new")}>
          <Plus className="size-4" />
          {t("labs.newLab")}
        </Button>
      </div>
      {isLoading ? (
        <Spinner />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {labs?.map((lab) => (
            <Card key={lab.id} className={cx("p-4 text-sm", !lab.is_active && "opacity-60")}>
              <div className="mb-2 flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold">{lab.name}</h3>
                  <p className="text-xs text-muted">
                    {[lab.contact_person, lab.phone].filter(Boolean).join(" · ") || "—"}
                    {!lab.is_active && ` · ${t("common.inactive")}`}
                  </p>
                </div>
                <div className="flex gap-1">
                  <Button size="sm" variant="secondary" onClick={() => setPricing(lab)}>
                    {t("labs.priceList")}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditing(lab)} aria-label={`${t("common.edit")} ${lab.name}`}>
                    <Pencil className="size-4" />
                  </Button>
                </div>
              </div>
              {lab.prices.length > 0 && (
                <ul className="divide-y divide-border">
                  {lab.prices.map((p) => (
                    <li key={p.id} className="flex justify-between py-1.5">
                      <span>{locale === "ar" ? p.procedure.name_ar : p.procedure.name_en}</span>
                      <span className="tabular-nums">{formatMoney(p.price, locale)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ))}
        </div>
      )}
      <Dialog open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? t("labs.newLab") : t("common.edit")}>
        {editing && <LabForm lab={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
      </Dialog>
      <Dialog open={!!pricing} onClose={() => setPricing(null)} title={`${t("labs.priceList")} · ${pricing?.name ?? ""}`} wide>
        {pricing && <PriceListForm lab={pricing} onDone={() => setPricing(null)} />}
      </Dialog>
    </>
  );
}

function LabForm({ lab, onDone }: { lab: Lab | null; onDone: () => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: (body: object) => apiFetch(lab ? `/labs/${lab.id}` : "/labs", { method: lab ? "PATCH" : "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["labs"] });
      onDone();
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    save.mutate({
      name: f.get("name"),
      phone: f.get("phone") || null,
      contact_person: f.get("contact_person") || null,
      ...(lab && { is_active: f.get("is_active") === "on" }),
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field label={t("labs.name")} error={errors.name} className="sm:col-span-2">
        <Input name="name" defaultValue={lab?.name} required autoFocus />
      </Field>
      <Field label={t("labs.phone")} error={errors.phone}>
        <Input name="phone" defaultValue={lab?.phone ?? ""} inputMode="tel" dir="ltr" />
      </Field>
      <Field label={t("labs.contact")}>
        <Input name="contact_person" defaultValue={lab?.contact_person ?? ""} />
      </Field>
      {lab && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="is_active" defaultChecked={lab.is_active} className="size-4 accent-[var(--primary)]" />
          {t("common.active")}
        </label>
      )}
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" loading={save.isPending}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}

function PriceListForm({ lab, onDone }: { lab: Lab; onDone: () => void }) {
  const t = useTranslations();
  const { locale } = useSession();
  const queryClient = useQueryClient();
  const { data: procedures = [] } = useQuery({ queryKey: ["procedures"], queryFn: () => apiFetch<Procedure[]>("/procedures") });
  const [rows, setRows] = useState(lab.prices.map((p) => ({ procedure_id: p.procedure_id, price: String(p.price / 100) })));
  const [error, setError] = useState<string>();

  const save = useMutation({
    mutationFn: () =>
      apiFetch(`/labs/${lab.id}/prices`, {
        method: "PUT",
        body: JSON.stringify({ prices: rows.filter((r) => r.procedure_id).map((r) => ({ procedure_id: r.procedure_id, price: toPiasters(r.price) ?? 0 })) }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["labs"] });
      toast.success(t("common.saved"));
      onDone();
    },
    onError: (e) => setError(Object.values(fieldErrors(e))[0] ?? (e as Error).message),
  });

  return (
    <div className="flex flex-col gap-3">
      {rows.map((row, i) => (
        <div key={i} className="flex items-center gap-2">
          <Select
            value={row.procedure_id || ""}
            onChange={(e) => setRows((r) => r.map((x, j) => (j === i ? { ...x, procedure_id: Number(e.target.value) } : x)))}
            aria-label={t("labs.procedure")}
          >
            <option value="">—</option>
            {procedures.map((p) => (
              <option key={p.id} value={p.id}>
                {locale === "ar" ? p.name_ar : p.name_en}
              </option>
            ))}
          </Select>
          <Input
            value={row.price}
            onChange={(e) => setRows((r) => r.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))}
            inputMode="decimal"
            className="w-36"
            dir="ltr"
            aria-label={t("labs.price")}
          />
          <button type="button" onClick={() => setRows((r) => r.filter((_, j) => j !== i))} className="grid size-10 shrink-0 place-items-center rounded-lg text-danger hover:bg-danger-soft" aria-label={t("common.delete")}>
            <Trash2 className="size-4" />
          </button>
        </div>
      ))}
      <Button type="button" size="sm" variant="secondary" className="self-start" onClick={() => setRows((r) => [...r, { procedure_id: 0, price: "" }])}>
        <Plus className="size-4" />
        {t("labs.addPrice")}
      </Button>
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex justify-end">
        <Button onClick={() => save.mutate()} loading={save.isPending}>
          {t("common.save")}
        </Button>
      </div>
    </div>
  );
}
