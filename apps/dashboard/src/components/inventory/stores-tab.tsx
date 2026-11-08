"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, History, PackagePlus, RefreshCcw, SlidersHorizontal, Warehouse } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { apiFetch, ApiError } from "@/lib/api";
import { formatMoney, formatQty, formatTime, toPiasters } from "@/lib/format";
import { fieldErrors } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { InventoryItem, RefillRow, StockMove, StoreStock, StoresResponse } from "@/lib/types";
import { Badge, Button, Card, cx, Dialog, EmptyState, Field, Input, Select, Spinner } from "../ui";

export function useStores() {
  const { branch } = useSession();
  return useQuery({ queryKey: ["inventory", "stores", branch?.id], queryFn: () => apiFetch<StoresResponse>("/inventory/stores") });
}

type Action = "refill" | "transfer" | "levels" | "receive" | "adjust" | "movements";

export function StoresTab() {
  const t = useTranslations("inventory");
  const { can, locale } = useSession();
  const { data, isLoading } = useStores();
  const [storeId, setStoreId] = useState<number | null>(null);
  const [action, setAction] = useState<Action | null>(null);

  if (isLoading || !data) return <Spinner />;
  const store = data.stores.find((s) => s.id === storeId) ?? data.stores[0];
  const parent = data.stores.find((s) => s.id === store?.parent_id);
  const items = new Map(data.items.map((i) => [i.id, i]));
  const lowCount = (s: StoreStock) => s.stock.filter((l) => l.low || l.qty < 0).length;

  return (
    <div className="grid gap-5 lg:grid-cols-[15rem_1fr]">
      <Card className="h-fit p-2">
        <ul role="listbox" aria-label={t("tabs.stores")}>
          {data.stores.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                role="option"
                aria-selected={store?.id === s.id}
                onClick={() => setStoreId(s.id)}
                className={cx(
                  "flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-start text-sm",
                  store?.id === s.id ? "bg-primary text-primary-foreground" : "hover:bg-surface-muted",
                  s.type === "sub" && "ps-6",
                  s.type === "consumable" && "ps-9",
                )}
              >
                <span className="truncate">{s.name}</span>
                {lowCount(s) > 0 && <Badge tone="danger">{lowCount(s)}</Badge>}
              </button>
            </li>
          ))}
        </ul>
      </Card>

      {store && (
        <Card className="p-4">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-semibold">
              <Warehouse className="size-5 text-primary" />
              {store.name}
              <Badge>{t(`types.${store.type}`)}</Badge>
            </h2>
            <div className="flex flex-wrap gap-2">
              {parent && can("inventory.move") && (
                <Button size="sm" onClick={() => setAction("refill")}>
                  <RefreshCcw className="size-4" />
                  {t("refill", { store: parent.name })}
                </Button>
              )}
              {can("inventory.move") && (
                <Button size="sm" variant="secondary" onClick={() => setAction("transfer")}>
                  <ArrowLeftRight className="size-4" />
                  {t("transfer")}
                </Button>
              )}
              {can("inventory.manage") && store.type === "main" && (
                <Button size="sm" variant="secondary" onClick={() => setAction("receive")}>
                  <PackagePlus className="size-4" />
                  {t("receive")}
                </Button>
              )}
              {can("inventory.manage") && (
                <>
                  <Button size="sm" variant="ghost" onClick={() => setAction("levels")}>
                    <SlidersHorizontal className="size-4" />
                    {t("levels")}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setAction("adjust")}>
                    {t("adjust")}
                  </Button>
                </>
              )}
              <Button size="sm" variant="ghost" onClick={() => setAction("movements")}>
                <History className="size-4" />
                {t("movements")}
              </Button>
            </div>
          </div>

          {store.stock.length === 0 ? (
            <EmptyState>{t("none")}</EmptyState>
          ) : (
            <table className="w-full text-sm">
              <thead className="border-b border-border text-xs text-muted">
                <tr>
                  <th className="px-3 py-2 text-start font-medium">{t("item")}</th>
                  <th className="px-3 py-2 text-end font-medium">{t("qty")}</th>
                  <th className="px-3 py-2 text-end font-medium">{t("min")}</th>
                  <th className="px-3 py-2 text-end font-medium">{t("par")}</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                {store.stock.map((line) => {
                  const item = items.get(line.item_id);
                  return (
                    <tr key={line.item_id} className={line.qty < 0 ? "bg-danger-soft/60" : undefined}>
                      <td className="px-3 py-2.5 font-medium">{item?.name}</td>
                      <td className={cx("px-3 py-2.5 text-end font-semibold", (line.low || line.qty < 0) && "text-danger")}>
                        {formatQty(line.qty, locale)} <span className="text-xs font-normal text-muted">{item?.unit}</span>
                      </td>
                      <td className="px-3 py-2.5 text-end text-muted">{line.min != null ? formatQty(line.min, locale) : "—"}</td>
                      <td className="px-3 py-2.5 text-end text-muted">{line.par != null ? formatQty(line.par, locale) : "—"}</td>
                      <td className="px-3 py-2.5 text-end">
                        {line.qty < 0 ? <Badge tone="danger">{t("shortage")}</Badge> : line.low ? <Badge tone="warning">{t("low")}</Badge> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          <Dialog open={action === "refill"} onClose={() => setAction(null)} title={t("refillTitle")} wide>
            {action === "refill" && parent && <RefillPanel store={store} parent={parent} items={items} onDone={() => setAction(null)} />}
          </Dialog>
          <Dialog open={action === "transfer"} onClose={() => setAction(null)} title={t("transfer")}>
            {action === "transfer" && <TransferForm from={store} stores={data.stores} items={data.items} onDone={() => setAction(null)} />}
          </Dialog>
          <Dialog open={action === "levels"} onClose={() => setAction(null)} title={`${t("levels")} · ${store.name}`} wide>
            {action === "levels" && <LevelsForm store={store} items={data.items} onDone={() => setAction(null)} />}
          </Dialog>
          <Dialog open={action === "receive"} onClose={() => setAction(null)} title={t("receive")}>
            {action === "receive" && <QuantityForm mode="receive" store={store} items={data.items} onDone={() => setAction(null)} />}
          </Dialog>
          <Dialog open={action === "adjust"} onClose={() => setAction(null)} title={t("adjust")}>
            {action === "adjust" && <QuantityForm mode="adjust" store={store} items={data.items} onDone={() => setAction(null)} />}
          </Dialog>
          <Dialog open={action === "movements"} onClose={() => setAction(null)} title={`${t("movements")} · ${store.name}`} wide>
            {action === "movements" && <Movements storeId={store.id} />}
          </Dialog>
        </Card>
      )}
    </div>
  );
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["inventory"] });
}

function RefillPanel({ store, parent, items, onDone }: { store: StoreStock; parent: StoreStock; items: Map<number, InventoryItem>; onDone: () => void }) {
  const t = useTranslations("inventory");
  const { locale } = useSession();
  const invalidate = useInvalidate();
  const { data: plan, isLoading } = useQuery({ queryKey: ["inventory", "refill", store.id], queryFn: () => apiFetch<RefillRow[]>(`/inventory/stores/${store.id}/refill`) });
  const run = useMutation({
    mutationFn: () => apiFetch(`/inventory/stores/${store.id}/refill`, { method: "POST" }),
    onSuccess: () => {
      invalidate();
      toast.success(t("refillDo"));
      onDone();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : "error"),
  });

  if (isLoading || !plan) return <Spinner />;
  if (plan.length === 0) return <p className="text-sm text-muted">{t("refillNothing")}</p>;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">{t("refillHint", { store: parent.name })}</p>
      <table className="w-full text-sm">
        <thead className="border-b border-border text-xs text-muted">
          <tr>
            <th className="px-3 py-2 text-start font-medium">{t("item")}</th>
            <th className="px-3 py-2 text-end font-medium">{t("qty")}</th>
            <th className="px-3 py-2 text-end font-medium">{t("par")}</th>
            <th className="px-3 py-2 text-end font-medium">{parent.name}</th>
            <th className="px-3 py-2 text-end font-medium">{t("transfer")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border tabular-nums">
          {plan.map((r) => (
            <tr key={r.item_id}>
              <td className="px-3 py-2">{items.get(r.item_id)?.name}</td>
              <td className="px-3 py-2 text-end">{formatQty(r.have, locale)}</td>
              <td className="px-3 py-2 text-end text-muted">{formatQty(r.par, locale)}</td>
              <td className={cx("px-3 py-2 text-end", r.available < r.need && "text-danger")}>{formatQty(r.available, locale)}</td>
              <td className="px-3 py-2 text-end font-semibold text-primary">{formatQty(r.qty, locale)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex justify-end">
        <Button onClick={() => run.mutate()} loading={run.isPending} disabled={plan.every((r) => r.qty === 0)}>
          {t("refillDo")}
        </Button>
      </div>
    </div>
  );
}

function TransferForm({ from, stores, items, onDone }: { from: StoreStock; stores: StoreStock[]; items: InventoryItem[]; onDone: () => void }) {
  const t = useTranslations();
  const invalidate = useInvalidate();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const inStock = from.stock.filter((l) => l.qty > 0);
  const save = useMutation({
    mutationFn: (body: object) => apiFetch("/inventory/transfer", { method: "POST", body: JSON.stringify(body) }),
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
    save.mutate({
      from_store_id: from.id,
      to_store_id: Number(f.get("to")),
      lines: [{ item_id: Number(f.get("item_id")), quantity: Number(f.get("quantity")) }],
      notes: f.get("notes") || null,
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field label={t("inventory.from")}>
        <Input value={from.name} disabled />
      </Field>
      <Field label={t("inventory.to")} error={errors.to_store_id}>
        <Select name="to" defaultValue={stores.find((s) => s.parent_id === from.id)?.id ?? ""}>
          {stores
            .filter((s) => s.id !== from.id)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
        </Select>
      </Field>
      <Field label={t("inventory.item")}>
        <Select name="item_id" required>
          {inStock.map((l) => {
            const item = items.find((i) => i.id === l.item_id);
            return (
              <option key={l.item_id} value={l.item_id}>
                {item?.name} ({l.qty} {item?.unit})
              </option>
            );
          })}
        </Select>
      </Field>
      <Field label={t("inventory.qty")} error={errors.qty ?? errors["lines.0.quantity"]}>
        <Input name="quantity" type="number" min={0.01} step={0.01} required dir="ltr" />
      </Field>
      <Field label={t("billing.notes")} className="sm:col-span-2">
        <Input name="notes" />
      </Field>
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" loading={save.isPending} disabled={inStock.length === 0}>
          {t("inventory.transfer")}
        </Button>
      </div>
    </form>
  );
}

function LevelsForm({ store, items, onDone }: { store: StoreStock; items: InventoryItem[]; onDone: () => void }) {
  const t = useTranslations();
  const invalidate = useInvalidate();
  const current = new Map(store.stock.map((l) => [l.item_id, l]));
  const [rows, setRows] = useState(items.filter((i) => i.is_active).map((i) => ({ item_id: i.id, min: String(current.get(i.id)?.min ?? ""), par: String(current.get(i.id)?.par ?? "") })));
  const [error, setError] = useState<string>();
  const save = useMutation({
    mutationFn: () =>
      apiFetch(`/inventory/stores/${store.id}/levels`, {
        method: "PUT",
        body: JSON.stringify({ levels: rows.filter((r) => r.par !== "").map((r) => ({ item_id: r.item_id, min: Number(r.min || 0), par: Number(r.par) })) }),
      }),
    onSuccess: () => {
      invalidate();
      onDone();
    },
    onError: (e) => setError(Object.values(fieldErrors(e))[0] ?? (e as Error).message),
  });
  const set = (i: number, key: "min" | "par", v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [key]: v } : x)));

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-[1fr_7rem_7rem] gap-2 text-xs text-muted">
        <span>{t("inventory.item")}</span>
        <span>{t("inventory.min")}</span>
        <span>{t("inventory.par")}</span>
      </div>
      {rows.map((r, i) => (
        <div key={r.item_id} className="grid grid-cols-[1fr_7rem_7rem] items-center gap-2 text-sm">
          <span>{items.find((x) => x.id === r.item_id)?.name}</span>
          <Input value={r.min} onChange={(e) => set(i, "min", e.target.value)} type="number" min={0} step={0.01} className="h-9" dir="ltr" aria-label={t("inventory.min")} />
          <Input value={r.par} onChange={(e) => set(i, "par", e.target.value)} type="number" min={0} step={0.01} className="h-9" dir="ltr" aria-label={t("inventory.par")} />
        </div>
      ))}
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex justify-end">
        <Button onClick={() => save.mutate()} loading={save.isPending}>
          {t("common.save")}
        </Button>
      </div>
    </div>
  );
}

function QuantityForm({ mode, store, items, onDone }: { mode: "receive" | "adjust"; store: StoreStock; items: InventoryItem[]; onDone: () => void }) {
  const t = useTranslations();
  const invalidate = useInvalidate();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: (body: object) => apiFetch(`/inventory/${mode}`, { method: "POST", body: JSON.stringify(body) }),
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
    const cost = f.get("unit_cost") ? toPiasters(f.get("unit_cost")) : null;
    save.mutate({
      store_id: store.id,
      item_id: Number(f.get("item_id")),
      quantity: Number(f.get("quantity")),
      unit_cost: cost,
      ...(mode === "adjust" ? { reason: f.get("reason") } : { notes: f.get("reason") || null }),
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      {mode === "adjust" && <p className="text-xs text-muted sm:col-span-2">{t("inventory.adjustHint")}</p>}
      <Field label={t("inventory.item")} className="sm:col-span-2">
        <Select name="item_id" required>
          {items
            .filter((i) => i.is_active)
            .map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} ({i.unit})
              </option>
            ))}
        </Select>
      </Field>
      <Field label={t("inventory.qty")} error={errors.quantity ?? errors.qty}>
        <Input name="quantity" type="number" step={0.01} required dir="ltr" min={mode === "receive" ? 0.01 : undefined} />
      </Field>
      <Field label={t("inventory.unitCost")} error={errors.unit_cost}>
        <Input name="unit_cost" inputMode="decimal" required={mode === "receive"} dir="ltr" />
      </Field>
      <Field label={mode === "adjust" ? t("inventory.reason") : t("billing.notes")} error={errors.reason} className="sm:col-span-2">
        <Input name="reason" required={mode === "adjust"} minLength={mode === "adjust" ? 3 : undefined} />
      </Field>
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" loading={save.isPending}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}

function Movements({ storeId }: { storeId: number }) {
  const t = useTranslations("inventory");
  const { locale } = useSession();
  const { data, isLoading } = useQuery({ queryKey: ["inventory", "movements", storeId], queryFn: () => apiFetch<StockMove[]>(`/inventory/stores/${storeId}/movements`) });
  if (isLoading || !data) return <Spinner />;
  if (!data.length) return <EmptyState>—</EmptyState>;
  return (
    <table className="w-full text-sm">
      <tbody className="divide-y divide-border tabular-nums">
        {data.map((m) => (
          <tr key={m.id}>
            <td className="whitespace-nowrap px-2 py-2 text-xs text-muted">
              {new Date(m.created_at).toLocaleDateString(locale === "ar" ? "ar-EG" : "en-GB")} {formatTime(m.created_at, locale)}
            </td>
            <td className="px-2 py-2">
              <Badge tone={m.quantity > 0 ? "success" : "neutral"}>{t(`moveTypes.${m.type}`)}</Badge>
            </td>
            <td className="px-2 py-2">{m.item.name}</td>
            <td className={cx("px-2 py-2 text-end font-semibold", m.quantity > 0 ? "text-success" : "text-danger")} dir="ltr">
              {m.quantity > 0 ? "+" : ""}
              {formatQty(m.quantity, locale)}
            </td>
            <td className="px-2 py-2 text-xs text-muted">
              {m.batch ? formatMoney(m.batch.unit_cost, locale) : t("shortage")} · {m.creator.name}
              {m.notes && ` · ${m.notes}`}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
