"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { apiFetch, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { Patient, PatientMessage } from "@/lib/types";
import { Card, Spinner } from "../ui";
import { MessageList } from "./message-list";

/** A patient's WhatsApp history and the opt-out switch (M-13). */
export function PatientMessages({ patient }: { patient: Patient }) {
  const t = useTranslations();
  const { can } = useSession();
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["messages", "patient", patient.id],
    queryFn: () => apiFetch<PatientMessage[]>(`/patients/${patient.id}/messages`),
  });
  const optOut = useMutation({
    mutationFn: (value: boolean) => apiFetch<Patient>(`/patients/${patient.id}`, { method: "PATCH", body: JSON.stringify({ messages_opt_out: value }) }),
    onSuccess: (updated) => {
      queryClient.setQueryData(["patient", patient.id], (old: Patient | undefined) => (old ? { ...old, messages_opt_out: updated.messages_opt_out } : old));
      toast.success(t("common.saved"));
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t("common.error")),
  });

  return (
    <div className="flex flex-col gap-4">
      <label className="flex items-start gap-3 rounded-xl border border-border bg-surface p-4 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-[var(--primary)]"
          checked={!!patient.messages_opt_out}
          disabled={!can("patients.update") || optOut.isPending}
          onChange={(e) => optOut.mutate(e.target.checked)}
        />
        <span>
          <span className="font-medium">{t("messages.optOut")}</span>
          <span className="block text-xs text-muted">{t("messages.optOutHint")}</span>
        </span>
      </label>
      <Card>{isLoading || !data ? <Spinner /> : <MessageList messages={data} showPatient={false} />}</Card>
    </div>
  );
}
