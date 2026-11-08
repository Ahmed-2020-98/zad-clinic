"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { apiFetch, ApiError } from "@/lib/api";
import { formatMoney, toPiasters } from "@/lib/format";
import { fieldErrors } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { Account, LedgerEntry, PaymentMethod } from "@/lib/types";
import { Button, Dialog, Field, Input, Select } from "../ui";

export const METHODS: PaymentMethod[] = ["cash", "card", "instapay", "wallet", "transfer"];
export type MoneyAction = "payment" | "discount" | "refund";

const ENDPOINT: Record<MoneyAction, string> = { payment: "payments", discount: "discounts", refund: "refunds" };
const TITLE: Record<MoneyAction, string> = { payment: "billing.collect", discount: "billing.discount", refund: "billing.refund" };

/** Collect a payment, give a discount or refund credit. Amounts typed in EGP, sent in piasters. */
export function MoneyDialog({
  patientId,
  action,
  suggested,
  onClose,
  onDone,
}: {
  patientId: number;
  action: MoneyAction | null;
  suggested?: number;
  onClose: () => void;
  onDone?: (result: { entry: LedgerEntry; account: Account }) => void;
}) {
  const t = useTranslations();
  return (
    <Dialog open={!!action} onClose={onClose} title={action ? t(TITLE[action]) : ""}>
      {action && <MoneyForm patientId={patientId} action={action} suggested={suggested} onDone={(r) => (onDone?.(r), onClose())} />}
    </Dialog>
  );
}

function MoneyForm({ patientId, action, suggested, onDone }: { patientId: number; action: MoneyAction; suggested?: number; onDone: (r: { entry: LedgerEntry; account: Account }) => void }) {
  const t = useTranslations();
  const { locale } = useSession();
  const queryClient = useQueryClient();
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiFetch<{ entry: LedgerEntry; account: Account }>(`/patients/${patientId}/${ENDPOINT[action]}`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["ledger", patientId] });
      queryClient.invalidateQueries({ queryKey: ["treatment", patientId] });
      queryClient.invalidateQueries({ queryKey: ["cashbox"] });
      toast.success(`${t(`billing.types.${action}`)}: ${formatMoney(result.entry.amount, locale)}`);
      onDone(result);
    },
    onError: (e) => {
      const f = fieldErrors(e);
      setErrors(f);
      if (!Object.keys(f).length) toast.error(e instanceof ApiError ? e.message : t("common.error"));
    },
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const amount = toPiasters(f.get("amount"));
    if (!amount) return setErrors({ amount: t("billing.amount") });
    setErrors({});
    save.mutate({
      amount,
      ...(action !== "discount" && { method: f.get("method") }),
      ...(action === "payment" && { reference: f.get("reference") || null }),
      notes: f.get("notes") || null,
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field label={t("billing.amount")} error={errors.amount}>
        <Input
          name="amount"
          inputMode="decimal"
          required
          autoFocus
          dir="ltr"
          defaultValue={suggested ? String(suggested / 100) : ""}
          className="text-lg font-semibold tabular-nums"
        />
      </Field>
      {action !== "discount" && (
        <Field label={t("billing.method")} error={errors.method}>
          <Select name="method" defaultValue="cash">
            {METHODS.map((m) => (
              <option key={m} value={m}>
                {t(`billing.methods.${m}`)}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {action === "payment" && (
        <Field label={t("billing.reference")} hint={t("common.optional")}>
          <Input name="reference" dir="ltr" />
        </Field>
      )}
      <Field label={action === "payment" ? t("billing.notes") : t("billing.reason")} error={errors.notes} className={action === "payment" ? undefined : "sm:col-span-2"}>
        <Input name="notes" required={action !== "payment"} minLength={action !== "payment" ? 3 : undefined} />
      </Field>
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" loading={save.isPending}>
          {t(TITLE[action])}
        </Button>
      </div>
    </form>
  );
}

/** Voiding keeps the entry visible with who voided it and why. */
export function VoidDialog({ entry, patientId, onClose }: { entry: LedgerEntry | null; patientId: number; onClose: () => void }) {
  const t = useTranslations();
  const { locale } = useSession();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string>();
  const save = useMutation({
    mutationFn: (reason: string) => apiFetch(`/ledger/${entry!.id}/void`, { method: "POST", body: JSON.stringify({ reason }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ledger", patientId] });
      queryClient.invalidateQueries({ queryKey: ["cashbox"] });
      onClose();
    },
    onError: (e) => setError(fieldErrors(e).reason ?? (e as Error).message),
  });

  return (
    <Dialog open={!!entry} onClose={onClose} title={t("billing.void")}>
      {entry && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(String(new FormData(e.currentTarget).get("reason")));
          }}
          className="flex flex-col gap-4"
        >
          <p className="text-sm">
            {t(`billing.types.${entry.type}`)} · <strong>{formatMoney(entry.amount, locale)}</strong>
          </p>
          <Field label={t("billing.voidReason")} error={error}>
            <Input name="reason" required minLength={3} autoFocus />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" variant="danger" loading={save.isPending}>
              {t("billing.void")}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
