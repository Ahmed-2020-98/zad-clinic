"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ban, CheckCheck, Clock, MessageSquareOff, RotateCw, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { apiFetch, ApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { MessageStatus, PatientMessage } from "@/lib/types";
import { Badge, cx, EmptyState } from "../ui";

const STATUS_TONE: Record<MessageStatus, "neutral" | "primary" | "success" | "warning" | "danger"> = {
  scheduled: "primary",
  sending: "primary",
  sent: "success",
  failed: "danger",
  cancelled: "neutral",
  skipped: "warning",
};

const STATUS_ICON = { scheduled: Clock, sending: Clock, sent: CheckCheck, failed: TriangleAlert, cancelled: Ban, skipped: MessageSquareOff };

/** next-intl reads dots as nesting, so "aftercare.surgery" is stored as "aftercare_surgery". */
export const kindKey = (kind: string) => kind.replaceAll(".", "_");


export function MessageStatusBadge({ status }: { status: MessageStatus }) {
  const t = useTranslations("messages.statuses");
  const Icon = STATUS_ICON[status];
  return (
    <Badge tone={STATUS_TONE[status]}>
      <Icon className="size-3" aria-hidden />
      {t(status)}
    </Badge>
  );
}

/** Messages as a timeline of cards: what goes out, when, and what happened to it. */
export function MessageList({ messages, showPatient = true }: { messages: PatientMessage[]; showPatient?: boolean }) {
  const t = useTranslations();
  const { can, locale } = useSession();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<number | null>(null);

  const act = useMutation({
    mutationFn: ({ id, action }: { id: number; action: "retry" | "cancel" }) => apiFetch<PatientMessage>(`/messages/${id}/${action}`, { method: "POST" }),
    onMutate: ({ id }) => setBusy(id),
    onSuccess: (_, { action }) => {
      queryClient.invalidateQueries({ queryKey: ["messages"] });
      toast.success(t(action === "retry" ? "messages.resent" : "messages.cancelled"));
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t("common.error")),
    onSettled: () => setBusy(null),
  });

  if (messages.length === 0) return <EmptyState>{t("messages.empty")}</EmptyState>;

  return (
    <ul className="flex flex-col divide-y divide-border">
      {messages.map((m) => {
        const waiting = m.status === "scheduled";
        const errorKey = m.error && ["opted_out", "no_phone", "appointment_changed", "too_late", "treatment_continues", "cancelled_by_staff"].includes(m.error) ? m.error : null;
        return (
          <li key={m.id} className={cx("flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:gap-4", (m.status === "cancelled" || m.status === "skipped") && "opacity-70")}>
            <div className="flex shrink-0 flex-col gap-1 sm:w-44">
              <div className="flex flex-wrap items-center gap-1.5">
                <MessageStatusBadge status={m.status} />
              </div>
              <time className="text-xs tabular-nums text-muted" dateTime={m.sent_at ?? m.send_at}>
                {formatDateTime(m.sent_at ?? m.send_at, locale, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
              </time>
            </div>

            <div className="min-w-0 flex-1">
              <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span className="font-semibold">{t(`messages.kinds.${kindKey(m.kind)}`)}</span>
                {showPatient && (
                  <Link href={`/patients/${m.patient.id}`} className="text-muted hover:text-foreground hover:underline">
                    {m.patient.full_name}
                  </Link>
                )}
                <span className="text-xs text-muted" dir="ltr">
                  +{m.to}
                </span>
              </div>
              <p className="whitespace-pre-line rounded-lg bg-surface-muted px-3 py-2 text-sm leading-relaxed">{m.body}</p>
              {(m.error || m.attempts > 1) && (
                <p className={cx("mt-1 text-xs", m.status === "failed" ? "text-danger" : "text-muted")}>
                  {errorKey ? t(`messages.errors.${errorKey}`) : m.error}
                  {m.attempts > 1 && ` · ${t("messages.attempts", { count: m.attempts })}`}
                </p>
              )}
            </div>

            {can("messages.send") && (waiting || m.status === "failed") && (
              <div className="flex shrink-0 gap-1 sm:flex-col">
                <button
                  type="button"
                  disabled={busy === m.id}
                  onClick={() => act.mutate({ id: m.id, action: "retry" })}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-medium hover:bg-surface-muted disabled:opacity-50"
                >
                  <RotateCw className="size-3.5" aria-hidden />
                  {t("messages.retry")}
                </button>
                {waiting && (
                  <button
                    type="button"
                    disabled={busy === m.id}
                    onClick={() => act.mutate({ id: m.id, action: "cancel" })}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-danger hover:bg-danger-soft disabled:opacity-50"
                  >
                    <Ban className="size-3.5" aria-hidden />
                    {t("messages.cancel")}
                  </button>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
