"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { kindKey } from "@/components/messages/message-list";
import { Badge, Button, Card, PageHeader, Spinner, Textarea } from "@/components/ui";
import { apiFetch, ApiError } from "@/lib/api";
import type { MessageTemplate } from "@/lib/types";

/** M-13: the texts sent to patients, editable and switchable one by one. */
export function MessageTemplatesView() {
  const t = useTranslations();
  const { data, isLoading } = useQuery({ queryKey: ["message-templates"], queryFn: () => apiFetch<MessageTemplate[]>("/message-templates") });

  return (
    <>
      <PageHeader title={t("settings.tabs.messages")}>
        <p className="max-w-2xl text-sm text-muted">{t("templates.intro")}</p>
      </PageHeader>
      {isLoading || !data ? (
        <Spinner />
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {data.map((tpl) => (
            <TemplateCard key={tpl.key} template={tpl} />
          ))}
        </div>
      )}
    </>
  );
}

function TemplateCard({ template }: { template: MessageTemplate }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [body, setBody] = useState(template.body);
  const area = useRef<HTMLTextAreaElement>(null);
  const dirty = body !== template.body;
  const sample = (key: string) => (t.has(`templates.sample.${key}`) ? t(`templates.sample.${key}`) : `{${key}}`);
  const preview = body.replace(/\{(\w+)\}/g, (_, key: string) => (template.vars.includes(key) ? sample(key) : `{${key}}`));

  const save = useMutation({
    mutationFn: (patch: Partial<Pick<MessageTemplate, "body" | "is_active">> & { reset?: boolean }) =>
      apiFetch<MessageTemplate>(`/message-templates/${template.key}`, { method: "PATCH", body: JSON.stringify(patch) }),
    onSuccess: (updated) => {
      queryClient.setQueryData<MessageTemplate[]>(["message-templates"], (list) => list?.map((x) => (x.key === updated.key ? updated : x)));
      setBody(updated.body);
      toast.success(t("common.saved"));
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t("common.error")),
  });

  // Insert a placeholder where the cursor is, so nobody has to type braces.
  function insert(name: string) {
    const el = area.current;
    const token = `{${name}}`;
    if (!el) return setBody((b) => b + token);
    const { selectionStart: s, selectionEnd: e } = el;
    setBody((b) => b.slice(0, s) + token + b.slice(e));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + token.length, s + token.length);
    });
  }

  const id = `tpl-${kindKey(template.key)}`;
  return (
    <Card className={template.is_active ? "p-4" : "p-4 opacity-75"}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold">
          <label htmlFor={id}>{t(`messages.kinds.${kindKey(template.key)}`)}</label>
          {template.customized && <Badge tone="accent">{t("templates.customized")}</Badge>}
        </h2>
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <span className={template.is_active ? "text-success" : "text-muted"}>{template.is_active ? t("templates.on") : t("templates.off")}</span>
          <input
            type="checkbox"
            role="switch"
            checked={template.is_active}
            disabled={save.isPending}
            onChange={(e) => save.mutate({ is_active: e.target.checked })}
            className="size-4 accent-[var(--primary)]"
          />
        </label>
      </div>

      {template.key === "survey" && !template.customized && <p className="mb-2 text-xs text-warning">{t("templates.surveyHint")}</p>}

      <Textarea id={id} ref={area} value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={1000} className="leading-relaxed" />

      <div className="mt-2 flex flex-wrap items-center gap-1.5" aria-label={t("templates.vars")}>
        <span className="text-xs text-muted">{t("templates.vars")}:</span>
        {template.vars.map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => insert(v)}
            title={`{${v}}`}
            aria-label={t("templates.insert", { name: t(`templates.varNames.${v}`) })}
            className="rounded-md border border-border px-2 py-0.5 text-xs hover:border-primary/50 hover:bg-surface-muted"
          >
            + {t(`templates.varNames.${v}`)}
          </button>
        ))}
      </div>

      <div className="mt-3 rounded-lg bg-surface-muted px-3 py-2">
        <div className="mb-1 text-xs text-muted">{t("templates.preview")}</div>
        <p className="whitespace-pre-line text-sm leading-relaxed">{preview}</p>
      </div>

      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {template.customized && (
          <Button variant="ghost" size="sm" onClick={() => save.mutate({ reset: true })} disabled={save.isPending}>
            <RotateCcw className="size-3.5" />
            {t("templates.reset")}
          </Button>
        )}
        <Button size="sm" onClick={() => save.mutate({ body })} disabled={!dirty || body.trim().length < 5} loading={save.isPending && dirty}>
          {t("common.save")}
        </Button>
      </div>
    </Card>
  );
}
