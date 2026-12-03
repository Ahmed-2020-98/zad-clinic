"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, CheckCircle2, FlaskConical, GripVertical, Plus, Printer, ShieldAlert, Stethoscope, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { apiFetch, ApiError } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { fieldErrors, useDoctors } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { Account, Procedure, TreatmentItem } from "@/lib/types";
import { AccountSummary } from "../billing/patient-account";
import { MoneyDialog } from "../billing/money-dialogs";
import { SendToLabDialog } from "../finance/send-to-lab";
import { Badge, Button, Card, cx, Dialog, EmptyState, Field, Input, Select, Spinner, Textarea } from "../ui";
import { DentalChart } from "./dental-chart";

type Plan = { items: TreatmentItem[]; account: Account };
type PaymentNeeded = { item: TreatmentItem; price: number; credit: number; due: number };

const SURFACES = ["M", "O", "D", "B", "L"] as const;
const STATUS_TONE = { diagnosed: "warning", planned: "primary", completed: "success", cancelled: "neutral" } as const;

const printLink = "inline-flex h-9 items-center gap-2 rounded-lg border border-border px-3 text-sm hover:bg-surface-muted";

export function TreatmentTab({ patientId }: { patientId: number }) {
  const t = useTranslations();
  const { can, hasRole, locale } = useSession();
  const queryClient = useQueryClient();
  const [teeth, setTeeth] = useState<number[]>([]);
  const [adding, setAdding] = useState(false);
  const [completing, setCompleting] = useState<TreatmentItem | null>(null);
  const [needsPayment, setNeedsPayment] = useState<PaymentNeeded | null>(null);
  const [collecting, setCollecting] = useState<number | null>(null);
  const [excepting, setExcepting] = useState<TreatmentItem | null>(null);
  const [dragged, setDragged] = useState<number | null>(null);
  const [toLab, setToLab] = useState<TreatmentItem | null>(null);

  const key = ["treatment", patientId];
  const { data, isLoading } = useQuery({ queryKey: key, queryFn: () => apiFetch<Plan>(`/patients/${patientId}/treatment`) });
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: key });
    queryClient.invalidateQueries({ queryKey: ["ledger", patientId] });
  };
  const onError = (e: unknown) => toast.error(e instanceof ApiError ? e.message : t("common.error"));

  const reorder = useMutation({
    mutationFn: (ids: number[]) => apiFetch<Plan>(`/patients/${patientId}/treatment/reorder`, { method: "POST", body: JSON.stringify({ ids }) }),
    onMutate: (ids) => {
      // Optimistic: the list moves immediately, the server confirms.
      const previous = queryClient.getQueryData<Plan>(key);
      if (previous) queryClient.setQueryData<Plan>(key, { ...previous, items: ids.map((id) => previous.items.find((i) => i.id === id)!) });
      return { previous };
    },
    onError: (e, _ids, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(key, ctx.previous);
      onError(e);
    },
    onSuccess: (plan) => queryClient.setQueryData(key, plan),
  });

  const update = useMutation({
    mutationFn: ({ id, body }: { id: number; body: object }) => apiFetch(`/treatment-items/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: refresh,
    onError,
  });

  const complete = useMutation({
    mutationFn: ({ item, performedBy }: { item: TreatmentItem; performedBy?: number }) =>
      apiFetch(`/treatment-items/${item.id}/complete`, { method: "POST", body: JSON.stringify({ performed_by: performedBy ?? null }) }),
    onSuccess: () => {
      setCompleting(null);
      refresh();
      toast.success(t("treatment.status.completed"));
    },
    onError: (e, { item }) => {
      if (e instanceof ApiError && e.code === "payment_required") {
        const b = e.body as { price: number; credit: number; due: number };
        setCompleting(null);
        setNeedsPayment({ item, price: b.price, credit: b.credit, due: b.due });
        return;
      }
      onError(e);
    },
  });

  if (isLoading || !data) return <Spinner />;
  const items = data.items;
  const visible = items.filter((i) => i.status !== "cancelled");
  const openTotal = items.filter((i) => i.status === "diagnosed" || i.status === "planned").reduce((sum, i) => sum + i.price, 0);
  const editable = can("treatment.manage");

  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    const ids = items.map((i) => i.id);
    const [moved] = ids.splice(from, 1);
    ids.splice(to, 0, moved);
    reorder.mutate(ids);
  };

  const startComplete = (item: TreatmentItem) => (hasRole("doctor") ? complete.mutate({ item }) : setCompleting(item));
  const where = (i: TreatmentItem) => (i.tooth ? `${i.tooth}${i.surfaces ? ` · ${i.surfaces}` : ""}` : i.arch ? t(`treatment.archNames.${i.arch}`) : t("treatment.wholeMouth"));

  return (
    <div className="flex flex-col gap-5">
      {can("billing.view") && <AccountSummary account={data.account} />}

      <Card className="p-4">
        <DentalChart items={items} selected={teeth} onChange={setTeeth} />
        {editable && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <span className="text-sm text-muted">{teeth.length ? t("treatment.selected", { count: teeth.length }) : t("treatment.noTeeth")}</span>
            <div className="flex gap-2">
              {teeth.length > 0 && (
                <Button variant="ghost" size="sm" onClick={() => setTeeth([])}>
                  {t("treatment.clear")}
                </Button>
              )}
              <Button size="sm" onClick={() => setAdding(true)}>
                <Plus className="size-4" />
                {t("treatment.add")}
              </Button>
            </div>
          </div>
        )}
      </Card>

      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">{t("treatment.plan")}</h2>
          <span className="text-sm text-muted">
            {t("treatment.total")}: <strong className="text-foreground tabular-nums">{formatMoney(openTotal, locale)}</strong>
          </span>
        </div>
        {items.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-2">
            {items.some((i) => i.status === "diagnosed" || i.status === "planned") && (
              <a href={`/print/treatment/${patientId}?kind=planned`} target="_blank" rel="noreferrer" className={printLink}>
                <Printer className="size-4" />
                {t("treatmentInvoice.printPlan")}
              </a>
            )}
            {items.some((i) => i.status === "completed") && (
              <a href={`/print/treatment/${patientId}?kind=done`} target="_blank" rel="noreferrer" className={printLink}>
                <Printer className="size-4" />
                {t("treatmentInvoice.printDone")}
              </a>
            )}
          </div>
        )}
        {editable && visible.length > 1 && <p className="mb-3 text-xs text-muted">{t("treatment.planHint")}</p>}
        {items.length === 0 ? (
          <EmptyState icon={<Stethoscope className="size-8" />}>{t("treatment.empty")}</EmptyState>
        ) : (
          <ol className="flex flex-col gap-2">
            {items.map((item, index) => {
              const open = item.status === "diagnosed" || item.status === "planned";
              return (
                <li
                  key={item.id}
                  draggable={editable}
                  onDragStart={() => setDragged(index)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragged !== null) move(dragged, index);
                    setDragged(null);
                  }}
                  className={cx(
                    "flex flex-wrap items-center gap-3 rounded-xl border border-border p-3 transition-colors",
                    dragged === index && "opacity-50",
                    item.status === "cancelled" && "opacity-50",
                    editable && "cursor-grab active:cursor-grabbing",
                  )}
                >
                  {editable && <GripVertical className="size-4 shrink-0 text-muted" aria-hidden />}
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-surface-muted text-xs font-bold tabular-nums">{index + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cx("font-medium", item.status === "cancelled" && "line-through")}>{locale === "ar" ? item.procedure.name_ar : item.procedure.name_en}</span>
                      <span className="rounded bg-surface-muted px-1.5 text-xs font-semibold tabular-nums" dir="ltr">
                        {where(item)}
                      </span>
                      <Badge tone={STATUS_TONE[item.status]}>{t(`treatment.status.${item.status}`)}</Badge>
                      {item.procedure.requires_lab && (
                        <Badge>
                          <FlaskConical className="size-3" /> {t("treatment.lab")}
                        </Badge>
                      )}
                    </div>
                    <div className="mt-0.5 text-xs text-muted">
                      {t("treatment.diagnosedBy", { name: item.diagnosed_by.name })}
                      {item.performed_by && ` · ${t("treatment.performedBy", { name: item.performed_by.name })}`}
                      {item.notes && ` · ${item.notes}`}
                    </div>
                    {item.payment_exception_at && open && (
                      <div className="mt-1 flex items-center gap-1 text-xs text-warning">
                        <ShieldAlert className="size-3.5" />
                        {t("treatment.exceptionBy", { name: item.exception_by?.name ?? "", reason: item.payment_exception_reason ?? "" })}
                      </div>
                    )}
                  </div>
                  <span className="font-semibold tabular-nums">{formatMoney(item.price, locale)}</span>
                  {item.procedure.requires_lab && item.status !== "cancelled" && (can("labs.manage") || can("treatment.manage")) && (
                    <Button size="sm" variant="secondary" onClick={() => setToLab(item)}>
                      <FlaskConical className="size-4" />
                      {t("labs.send")}
                    </Button>
                  )}
                  {open && (
                    <div className="flex flex-wrap items-center gap-1">
                      {editable && (
                        <>
                          <Button size="sm" variant="ghost" onClick={() => move(index, index - 1)} disabled={index === 0} aria-label={t("treatment.moveUp")}>
                            <ArrowUp className="size-4" />
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => move(index, index + 1)} disabled={index === items.length - 1} aria-label={t("treatment.moveDown")}>
                            <ArrowDown className="size-4" />
                          </Button>
                          {item.status === "diagnosed" && (
                            <Button size="sm" variant="secondary" onClick={() => update.mutate({ id: item.id, body: { status: "planned" } })}>
                              {t("treatment.markPlanned")}
                            </Button>
                          )}
                          <Button size="sm" onClick={() => startComplete(item)} loading={complete.isPending && complete.variables?.item.id === item.id}>
                            <CheckCircle2 className="size-4" />
                            {t("treatment.complete")}
                          </Button>
                          <Button size="sm" variant="ghost" className="text-danger" onClick={() => update.mutate({ id: item.id, body: { status: "cancelled" } })} aria-label={t("treatment.cancel")}>
                            <X className="size-4" />
                          </Button>
                        </>
                      )}
                      {can("billing.override") && !item.payment_exception_at && (
                        <Button size="sm" variant="ghost" onClick={() => setExcepting(item)} title={t("treatment.exception")} aria-label={t("treatment.exception")}>
                          <ShieldAlert className="size-4" />
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </Card>

      <Dialog open={adding} onClose={() => setAdding(false)} title={t("treatment.add")}>
        {adding && (
          <AddProcedureForm
            patientId={patientId}
            teeth={teeth}
            onDone={() => {
              setAdding(false);
              setTeeth([]);
              refresh();
            }}
          />
        )}
      </Dialog>

      <Dialog open={!!completing} onClose={() => setCompleting(null)} title={t("treatment.complete")}>
        {completing && <PerformerForm loading={complete.isPending} onSubmit={(doctorId) => complete.mutate({ item: completing, performedBy: doctorId })} />}
      </Dialog>

      <Dialog open={!!needsPayment} onClose={() => setNeedsPayment(null)} title={t("treatment.paymentRequired")}>
        {needsPayment && (
          <div className="flex flex-col gap-4 text-sm">
            <p>
              {t("treatment.paymentRequiredHint", {
                price: formatMoney(needsPayment.price, locale),
                credit: formatMoney(needsPayment.credit, locale),
                due: formatMoney(needsPayment.due, locale),
              })}
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              {can("billing.override") && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setExcepting(needsPayment.item);
                    setNeedsPayment(null);
                  }}
                >
                  {t("treatment.exception")}
                </Button>
              )}
              {can("billing.collect") && (
                <Button
                  onClick={() => {
                    setCollecting(needsPayment.due);
                    setNeedsPayment(null);
                  }}
                >
                  {t("treatment.collectNow")}
                </Button>
              )}
            </div>
          </div>
        )}
      </Dialog>

      <MoneyDialog patientId={patientId} action={collecting !== null ? "payment" : null} suggested={collecting ?? undefined} onClose={() => setCollecting(null)} onDone={refresh} />

      <SendToLabDialog item={toLab} onClose={() => setToLab(null)} />

      <Dialog open={!!excepting} onClose={() => setExcepting(null)} title={t("treatment.exception")}>
        {excepting && (
          <ExceptionForm
            item={excepting}
            onDone={() => {
              setExcepting(null);
              refresh();
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

function AddProcedureForm({ patientId, teeth, onDone }: { patientId: number; teeth: number[]; onDone: () => void }) {
  const t = useTranslations();
  const { locale } = useSession();
  const [procedureId, setProcedureId] = useState<number | "">("");
  const [surfaces, setSurfaces] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { data: procedures = [] } = useQuery({ queryKey: ["procedures"], queryFn: () => apiFetch<Procedure[]>("/procedures"), staleTime: 5 * 60_000 });
  const procedure = procedures.find((p) => p.id === procedureId);
  const needsTeeth = procedure && (procedure.scope === "tooth" || procedure.scope === "surface");
  const categories = [...new Set(procedures.map((p) => p.category))];

  const save = useMutation({
    mutationFn: (body: object) => apiFetch(`/patients/${patientId}/treatment`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: onDone,
    onError: (e) => setErrors(fieldErrors(e)),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setErrors({});
    save.mutate({
      procedure_id: procedureId,
      teeth: needsTeeth ? teeth : [],
      surfaces: procedure?.scope === "surface" ? surfaces.join("") : null,
      arch: procedure?.scope === "arch" ? f.get("arch") : null,
      notes: f.get("notes") || null,
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label={t("treatment.procedure")} error={errors.procedure_id}>
        <Select required value={procedureId} onChange={(e) => setProcedureId(e.target.value ? Number(e.target.value) : "")} autoFocus>
          <option value="" disabled>
            —
          </option>
          {categories.map((c) => (
            <optgroup key={c} label={t(`treatment.categories.${c}`)}>
              {procedures
                .filter((p) => p.category === c)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {locale === "ar" ? p.name_ar : p.name_en} — {formatMoney(p.price, locale)}
                  </option>
                ))}
            </optgroup>
          ))}
        </Select>
      </Field>

      {needsTeeth && (
        <div className="text-sm">
          <span className="font-medium">{t("treatment.teeth")}: </span>
          {teeth.length ? (
            <span className="font-semibold tabular-nums" dir="ltr">
              {teeth.join(", ")}
            </span>
          ) : (
            <span className="text-danger">{t("treatment.noTeeth")}</span>
          )}
          {errors.teeth && <p className="mt-1 text-xs text-danger">{errors.teeth}</p>}
        </div>
      )}

      {procedure?.scope === "surface" && (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">{t("treatment.surfaces")}</legend>
          <div className="flex flex-wrap gap-2">
            {SURFACES.map((s) => (
              <label key={s} className="flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10">
                <input
                  type="checkbox"
                  checked={surfaces.includes(s)}
                  onChange={(e) => setSurfaces((list) => (e.target.checked ? [...list, s] : list.filter((x) => x !== s)))}
                  className="size-4 accent-[var(--primary)]"
                />
                {t(`treatment.surfaceNames.${s}`)}
              </label>
            ))}
          </div>
          {errors.surfaces && <p className="mt-1 text-xs text-danger">{errors.surfaces}</p>}
        </fieldset>
      )}

      {procedure?.scope === "arch" && (
        <Field label={t("treatment.arch")} error={errors.arch}>
          <Select name="arch" defaultValue="upper">
            <option value="upper">{t("treatment.archNames.upper")}</option>
            <option value="lower">{t("treatment.archNames.lower")}</option>
          </Select>
        </Field>
      )}

      <Field label={t("billing.notes")}>
        <Textarea name="notes" className="min-h-16" />
      </Field>
      <div className="flex justify-end">
        <Button type="submit" loading={save.isPending} disabled={!procedure || (needsTeeth && teeth.length === 0)}>
          {t("treatment.add")}
        </Button>
      </div>
    </form>
  );
}

/** For a non-doctor (e.g. admin) marking work done: who performed it, for the doctor's earnings later. */
function PerformerForm({ loading, onSubmit }: { loading: boolean; onSubmit: (doctorId: number) => void }) {
  const t = useTranslations();
  const { data: doctors = [] } = useDoctors();
  const [doctorId, setDoctorId] = useState<number | "">("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (doctorId) onSubmit(doctorId);
      }}
      className="flex flex-col gap-4"
    >
      <Field label={t("appointments.doctor")}>
        <Select required value={doctorId} onChange={(e) => setDoctorId(Number(e.target.value))}>
          <option value="" disabled>
            —
          </option>
          {doctors.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </Select>
      </Field>
      <div className="flex justify-end">
        <Button type="submit" loading={loading}>
          {t("treatment.complete")}
        </Button>
      </div>
    </form>
  );
}

function ExceptionForm({ item, onDone }: { item: TreatmentItem; onDone: () => void }) {
  const t = useTranslations();
  const { locale } = useSession();
  const [error, setError] = useState<string>();
  const save = useMutation({
    mutationFn: (reason: string) => apiFetch(`/treatment-items/${item.id}/payment-exception`, { method: "POST", body: JSON.stringify({ reason }) }),
    onSuccess: onDone,
    onError: (e) => setError(fieldErrors(e).reason ?? (e as Error).message),
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(String(new FormData(e.currentTarget).get("reason")));
      }}
      className="flex flex-col gap-4"
    >
      <p className="text-sm">
        <strong>{locale === "ar" ? item.procedure.name_ar : item.procedure.name_en}</strong> · {formatMoney(item.price, locale)}
      </p>
      <p className="text-xs text-muted">{t("treatment.exceptionHint")}</p>
      <Field label={t("treatment.exceptionReason")} error={error}>
        <Input name="reason" required minLength={3} autoFocus />
      </Field>
      <div className="flex justify-end">
        <Button type="submit" variant="accent" loading={save.isPending}>
          {t("treatment.exception")}
        </Button>
      </div>
    </form>
  );
}
