"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { fieldErrors } from "@/lib/hooks";
import type { SupportKind } from "@/lib/types";
import { Button, Dialog, Field, Select, Textarea } from "../ui";

const KINDS: SupportKind[] = ["problem", "request", "question"];

/** P9: send a problem, request or question from any screen; the screen goes with it. */
export function ReportDialog({ open, onClose, defaultMessage = "" }: { open: boolean; onClose: () => void; defaultMessage?: string }) {
  const t = useTranslations("support");
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const send = useMutation({
    mutationFn: (body: object) => apiFetch("/support-tickets", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["support"] });
      toast.success(t("sent"));
      setErrors({});
      onClose();
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    send.mutate({
      kind: f.get("kind"),
      message: (f.get("message") as string).trim(),
      page: pathname + window.location.search,
      meta: { viewport: `${window.innerWidth}x${window.innerHeight}`, agent: navigator.userAgent.slice(0, 300), language: document.documentElement.lang },
    });
  }

  return (
    <Dialog open={open} onClose={onClose} title={t("new")}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label={t("kind")}>
          <Select name="kind" defaultValue="problem">
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`kinds.${k}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("message")} hint={t("messageHint")} error={errors.message}>
          <Textarea name="message" rows={5} required minLength={5} defaultValue={defaultMessage} autoFocus />
        </Field>
        <div className="flex items-center justify-between gap-3 text-xs text-muted">
          <span dir="ltr" className="truncate">
            {pathname}
          </span>
          <Button type="submit" loading={send.isPending}>
            {t("send")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
