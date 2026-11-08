"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, ShoppingCart, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { apiFetch, ApiError } from "@/lib/api";
import { formatDate, formatMoney, formatQty, toPiasters } from "@/lib/format";
import { fieldErrors } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { Component, InventoryItem, PoSuggestion, Procedure, PurchaseOrder, Valuation } from "@/lib/types";
import { Badge, Button, Card, Dialog, EmptyState, Field, Input, Select, Spinner } from "../ui";

const PO_TONE = { draft: "neutral", ordered: "warning", received: "success", cancelled: "neutral" } as const;

type Line = { item_id: number; quantity: string; unit_cost: string };

/** M-12 purchasing: suggestions from reorder levels and the draft → ordered → received flow. */
export function PurchasingTab() {
  const t = useTranslations("inventory");
  const { locale, branch } = useSession();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Line[] | null>(null);
  const { data: suggestions = [] } = useQuery({ queryKey: ["inventory", "po-suggestions", branch?.id], queryFn: () => apiFetch<PoSuggestion[]>("/purchase-orders/suggestions") });
  const { data: orders, isLoading } = useQuery({ queryKey: ["inventory", "pos", branch?.id], queryFn: () => apiFetch<PurchaseOrder[]>("/purchase-orders") });

  const step = useMutation({
    mutationFn: ({ id, action }: { id: number; action: "order" | "receive" | "cancel" }) => apiFetch(`/purchase-orders/${id}/${action}`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["inventory"] }),
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "error"),
  });

  return (
    <div className="flex flex-col gap-5">
      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">{t("suggestions")}</h2>
          <div className="flex gap-2">
            {suggestions.length > 0 && (
              <Button size="sm" onClick={() => setDraft(suggestions.map((s) => ({ item_id: s.item.id, quantity: String(s.quantity), unit_cost: String(s.unit_cost / 100) })))}>
                <ShoppingCart className="size-4" />
                {t("createPo")}
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={() => setDraft([{ item_id: 0, quantity: "", unit_cost: "" }])}>
              <Plus className="size-4" />
              {t("newPo")}
            </Button>
          </div>
        </div>
        {suggestions.length === 0 ? (
          <p className="text-sm text-muted">{t("noSuggestions")}</p>
        ) : (
          <ul className="divide-y divide-border text-sm tabular-nums">
            {suggestions.map((s) => (
              <li key={s.item.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="font-medium">{s.item.name}</span>
                <span className="text-muted">
                  {formatQty(s.have, locale)} / {t("min")} {formatQty(s.min, locale)} → <strong className="text-foreground">+{formatQty(s.quantity, locale)}</strong> {s.item.unit}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {isLoading ? (
        <Spinner />
      ) : (
        orders?.map((po) => (
          <Card key={po.id} className="p-4 text-sm">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{t("po", { id: po.id })}</span>
                <Badge tone={PO_TONE[po.status]}>{t(`poStatus.${po.status}`)}</Badge>
                <span className="text-muted">
                  {po.supplier} · {formatDate(po.created_at, locale)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-semibold tabular-nums">{formatMoney(po.total, locale)}</span>
                {po.status === "draft" && (
                  <Button size="sm" variant="secondary" onClick={() => step.mutate({ id: po.id, action: "order" })}>
                    {t("order")}
                  </Button>
                )}
                {po.status === "ordered" && (
                  <Button size="sm" onClick={() => step.mutate({ id: po.id, action: "receive" })} loading={step.isPending && step.variables?.id === po.id}>
                    {t("receivePo")}
                  </Button>
                )}
                {(po.status === "draft" || po.status === "ordered") && (
                  <Button size="sm" variant="ghost" className="text-danger" onClick={() => step.mutate({ id: po.id, action: "cancel" })}>
                    {t("cancelPo")}
                  </Button>
                )}
              </div>
            </div>
            <ul className="text-muted">
              {po.lines.map((l) => (
                <li key={l.id} className="tabular-nums">
                  {l.item.name}: {formatQty(l.quantity, locale)} {l.item.unit} × {formatMoney(l.unit_cost, locale)}
                </li>
              ))}
            </ul>
          </Card>
        ))
      )}
      <Dialog open={!!draft} onClose={() => setDraft(null)} title={t("newPo")} wide>
        {draft && <PoForm initial={draft} onDone={() => setDraft(null)} />}
      </Dialog>
    </div>
  );
}

function PoForm({ initial, onDone }: { initial: Line[]; onDone: () => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [lines, setLines] = useState<Line[]>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { data: items = [] } = useQuery({ queryKey: ["inventory", "items"], queryFn: () => apiFetch<InventoryItem[]>("/inventory/items") });
  const save = useMutation({
    mutationFn: (body: object) => apiFetch("/purchase-orders", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      onDone();
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });
  const set = (i: number, patch: Partial<Line>) => setLines((l) => l.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    save.mutate({
      supplier: f.get("supplier"),
      notes: f.get("notes") || null,
      lines: lines.filter((l) => l.item_id).map((l) => ({ item_id: l.item_id, quantity: Number(l.quantity), unit_cost: toPiasters(l.unit_cost) ?? 0 })),
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label={t("inventory.supplier")} error={errors.supplier}>
        <Input name="supplier" required autoFocus />
      </Field>
      <div className="flex flex-col gap-2">
        {lines.map((l, i) => (
          <div key={i} className="grid grid-cols-[1fr_6rem_7rem_2.5rem] items-center gap-2">
            <Select value={l.item_id || ""} onChange={(e) => set(i, { item_id: Number(e.target.value) })} aria-label={t("inventory.item")}>
              <option value="">—</option>
              {items.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.name} ({it.unit})
                </option>
              ))}
            </Select>
            <Input value={l.quantity} onChange={(e) => set(i, { quantity: e.target.value })} type="number" step={0.01} min={0.01} placeholder={t("inventory.qty")} dir="ltr" aria-label={t("inventory.qty")} />
            <Input value={l.unit_cost} onChange={(e) => set(i, { unit_cost: e.target.value })} inputMode="decimal" placeholder={t("inventory.unitCost")} dir="ltr" aria-label={t("inventory.unitCost")} />
            <button type="button" onClick={() => setLines((x) => x.filter((_, j) => j !== i))} className="grid size-10 place-items-center rounded-lg text-danger hover:bg-danger-soft" aria-label={t("common.delete")}>
              <Trash2 className="size-4" />
            </button>
          </div>
        ))}
        <Button type="button" size="sm" variant="secondary" className="self-start" onClick={() => setLines((x) => [...x, { item_id: 0, quantity: "", unit_cost: "" }])}>
          <Plus className="size-4" />
          {t("inventory.addLine")}
        </Button>
        {errors.lines && <p className="text-xs text-danger">{errors.lines}</p>}
      </div>
      <Field label={t("billing.notes")}>
        <Input name="notes" />
      </Field>
      <div className="flex justify-end">
        <Button type="submit" loading={save.isPending}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}

/** Items catalogue and, per procedure, the materials it consumes. */
export function ItemsTab() {
  const t = useTranslations();
  const { locale } = useSession();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<InventoryItem | "new" | null>(null);
  const [procedureId, setProcedureId] = useState<number | "">("");
  const { data: items = [] } = useQuery({ queryKey: ["inventory", "items"], queryFn: () => apiFetch<InventoryItem[]>("/inventory/items") });
  const { data: procedures = [] } = useQuery({ queryKey: ["procedures"], queryFn: () => apiFetch<Procedure[]>("/procedures") });

  const toggle = useMutation({
    mutationFn: (i: InventoryItem) => apiFetch(`/inventory/items/${i.id}`, { method: "PATCH", body: JSON.stringify({ is_active: !i.is_active }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["inventory"] }),
  });

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card className="p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">{t("inventory.tabs.items")}</h2>
          <Button size="sm" onClick={() => setEditing("new")}>
            <Plus className="size-4" />
            {t("inventory.newItem")}
          </Button>
        </div>
        <ul className="divide-y divide-border text-sm">
          {items.map((i) => (
            <li key={i.id} className={`flex items-center justify-between gap-2 py-2 ${i.is_active ? "" : "opacity-60"}`}>
              <span>
                <span className="font-medium">{i.name}</span> <span className="text-muted">· {i.unit}</span>
              </span>
              <span className="flex items-center gap-1">
                <button type="button" onClick={() => toggle.mutate(i)} aria-pressed={i.is_active} className="rounded-full">
                  <Badge tone={i.is_active ? "success" : "neutral"}>{i.is_active ? t("common.active") : t("common.inactive")}</Badge>
                </button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(i)} aria-label={`${t("common.edit")} ${i.name}`}>
                  <Pencil className="size-4" />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      </Card>
      <Card className="p-4">
        <h2 className="mb-1 font-semibold">{t("inventory.components")}</h2>
        <p className="mb-3 text-xs text-muted">{t("inventory.componentsHint")}</p>
        <Field label={t("inventory.procedure")}>
          <Select value={procedureId} onChange={(e) => setProcedureId(e.target.value ? Number(e.target.value) : "")}>
            <option value="">—</option>
            {procedures.map((p) => (
              <option key={p.id} value={p.id}>
                {locale === "ar" ? p.name_ar : p.name_en}
              </option>
            ))}
          </Select>
        </Field>
        {procedureId !== "" && <ComponentsEditor key={procedureId} procedureId={procedureId} items={items} />}
      </Card>
      <Dialog open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? t("inventory.newItem") : t("common.edit")}>
        {editing && <ItemForm item={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
      </Dialog>
    </div>
  );
}

function ItemForm({ item, onDone }: { item: InventoryItem | null; onDone: () => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: (body: object) => apiFetch(item ? `/inventory/items/${item.id}` : "/inventory/items", { method: item ? "PATCH" : "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      onDone();
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        save.mutate({ name: f.get("name"), unit: f.get("unit"), category: f.get("category") || null });
      }}
      className="grid gap-4 sm:grid-cols-2"
    >
      <Field label={t("inventory.name")} error={errors.name} className="sm:col-span-2">
        <Input name="name" defaultValue={item?.name} required autoFocus />
      </Field>
      <Field label={t("inventory.unit")} error={errors.unit}>
        <Input name="unit" defaultValue={item?.unit} required />
      </Field>
      <Field label={t("inventory.category")}>
        <Input name="category" defaultValue={item?.category ?? ""} />
      </Field>
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" loading={save.isPending}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}

function ComponentsEditor({ procedureId, items }: { procedureId: number; items: InventoryItem[] }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["inventory", "components", procedureId], queryFn: () => apiFetch<Component[]>(`/procedures/${procedureId}/components`) });
  const [rows, setRows] = useState<{ item_id: number; quantity: string }[] | null>(null);
  const current = rows ?? data?.map((c) => ({ item_id: c.item_id, quantity: String(c.quantity) })) ?? [];
  const save = useMutation({
    mutationFn: () =>
      apiFetch(`/procedures/${procedureId}/components`, {
        method: "PUT",
        body: JSON.stringify({ components: current.filter((r) => r.item_id && Number(r.quantity) > 0).map((r) => ({ item_id: r.item_id, quantity: Number(r.quantity) })) }),
      }),
    onSuccess: () => {
      setRows(null);
      queryClient.invalidateQueries({ queryKey: ["inventory", "components", procedureId] });
      toast.success(t("common.saved"));
    },
    onError: (e) => toast.error(Object.values(fieldErrors(e))[0] ?? (e as Error).message),
  });
  const set = (i: number, patch: Partial<{ item_id: number; quantity: string }>) => setRows(current.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  if (isLoading) return <Spinner />;
  return (
    <div className="mt-3 flex flex-col gap-2">
      {current.map((r, i) => (
        <div key={i} className="grid grid-cols-[1fr_6rem_2.5rem] items-center gap-2">
          <Select value={r.item_id || ""} onChange={(e) => set(i, { item_id: Number(e.target.value) })} aria-label={t("inventory.item")}>
            <option value="">—</option>
            {items.map((it) => (
              <option key={it.id} value={it.id}>
                {it.name} ({it.unit})
              </option>
            ))}
          </Select>
          <Input value={r.quantity} onChange={(e) => set(i, { quantity: e.target.value })} type="number" step={0.01} min={0.01} dir="ltr" aria-label={t("inventory.qty")} />
          <button type="button" onClick={() => setRows(current.filter((_, j) => j !== i))} className="grid size-10 place-items-center rounded-lg text-danger hover:bg-danger-soft" aria-label={t("common.delete")}>
            <Trash2 className="size-4" />
          </button>
        </div>
      ))}
      <div className="flex justify-between">
        <Button type="button" size="sm" variant="secondary" onClick={() => setRows([...current, { item_id: 0, quantity: "" }])}>
          <Plus className="size-4" />
          {t("inventory.addComponent")}
        </Button>
        <Button size="sm" onClick={() => save.mutate()} loading={save.isPending} disabled={rows === null}>
          {t("common.save")}
        </Button>
      </div>
    </div>
  );
}

/** Stock value at each batch's purchase cost, for Zakat. */
export function ValuationTab() {
  const t = useTranslations("inventory");
  const { locale, branch, can } = useSession();
  const [all, setAll] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ["inventory", "valuation", branch?.id, all], queryFn: () => apiFetch<Valuation>(`/inventory/valuation${all ? "?all=1" : ""}`) });

  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">{t("valuationHint")}</p>
        {can("settings.manage") && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} className="size-4 accent-[var(--primary)]" />
            {t("allBranches")}
          </label>
        )}
      </div>
      {isLoading || !data ? (
        <Spinner />
      ) : data.items.length === 0 ? (
        <EmptyState>{t("none")}</EmptyState>
      ) : (
        <table className="w-full text-sm">
          <thead className="border-b border-border text-xs text-muted">
            <tr>
              <th className="px-3 py-2 text-start font-medium">{t("item")}</th>
              <th className="px-3 py-2 text-end font-medium">{t("qty")}</th>
              <th className="px-3 py-2 text-end font-medium">{t("value")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border tabular-nums">
            {data.items.map((r) => (
              <tr key={r.item_id}>
                <td className="px-3 py-2">{r.name}</td>
                <td className="px-3 py-2 text-end">{formatQty(r.quantity, locale)}</td>
                <td className="px-3 py-2 text-end">{formatMoney(r.value, locale)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-border font-bold tabular-nums">
            <tr>
              <td className="px-3 py-3" colSpan={2}>
                {t("total")}
              </td>
              <td className="px-3 py-3 text-end">{formatMoney(data.total, locale)}</td>
            </tr>
          </tfoot>
        </table>
      )}
    </Card>
  );
}
