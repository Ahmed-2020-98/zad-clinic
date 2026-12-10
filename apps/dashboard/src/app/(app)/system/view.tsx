"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Clock, DatabaseBackup, LifeBuoy, MessageCircle, Server } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { Badge, Button, Card, cx, EmptyState, PageHeader, Spinner } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { formatBytes, formatDateTime } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { SystemHealth } from "@/lib/types";

/** P9: the daily check during the support weeks — backups, cron, queue, messages and errors. */
export function SystemView() {
  const t = useTranslations("system");
  const { locale } = useSession();
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["system-health"], queryFn: () => apiFetch<SystemHealth>("/system/health"), refetchInterval: 60_000 });
  const resolve = useMutation({
    mutationFn: (id: number) => apiFetch(`/system/errors/${id}`, { method: "PATCH" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["system-health"] });
      toast.success(t("resolved"));
    },
  });
  const when = (v: string) => formatDateTime(v, locale);

  if (isLoading || !data) return <Spinner />;
  const c = data.checks;

  return (
    <>
      <PageHeader title={t("title")}>
        <p className="text-sm text-muted">{t("intro")}</p>
      </PageHeader>

      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Check icon={<DatabaseBackup className="size-5" />} title={t("backup")} ok={c.backup.ok}>
          {c.backup.last ? t("backupLast", { when: when(c.backup.last.at), size: formatBytes(c.backup.last.size) }) : t("backupNone")}
          <div className="text-xs text-muted">{t("backupCount", { n: c.backup.count })}</div>
          <div className="text-xs text-muted">
            {!c.backup.offsite.configured
              ? t("offsiteOff")
              : c.backup.offsite.last_at
                ? t("offsiteLast", { when: when(c.backup.offsite.last_at) })
                : t("offsiteNone")}
          </div>
        </Check>
        <Check icon={<Clock className="size-5" />} title={t("scheduler")} ok={c.scheduler.ok}>
          {c.scheduler.last ? t("schedulerLast", { when: when(c.scheduler.last) }) : t("schedulerNone")}
        </Check>
        <Check icon={<Server className="size-5" />} title={t("queue")} ok={c.queue.ok}>
          {t("queueDetail", { pending: c.queue.pending, failed: c.queue.failed })}
        </Check>
        <Check icon={<MessageCircle className="size-5" />} title={t("messages")} ok={c.messages.ok}>
          {t("messagesDetail", { n: c.messages.failed_7d })}
          <div className="text-xs text-muted">
            {t("messagesChannel", { channel: c.messages.channel })}
            {c.messages.session && ` · ${t(c.messages.session === "WORKING" ? "whatsappLinked" : "whatsappNotLinked", { status: c.messages.session })}`}
          </div>
        </Check>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_18rem]">
        <Card className="p-4">
          <h2 className="mb-3 flex items-center gap-2 font-semibold">
            {t("errors")} {data.errors_open > 0 && <Badge tone="danger">{data.errors_open}</Badge>}
          </h2>
          {data.errors.length === 0 ? (
            <EmptyState icon={<CheckCircle2 className="size-8 text-success" />}>{t("errorsEmpty")}</EmptyState>
          ) : (
            <ul className="divide-y divide-border">
              {data.errors.map((e) => (
                <li key={e.id} className="flex flex-col gap-1.5 py-3 sm:flex-row sm:items-start sm:gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={e.source === "api" ? "primary" : "accent"}>{t(`sources.${e.source}`)}</Badge>
                      <Badge tone={e.count > 5 ? "danger" : "warning"}>{t("times", { n: e.count })}</Badge>
                      <span className="truncate font-mono text-xs text-muted" dir="ltr">
                        {e.type.split("\\").pop()}
                      </span>
                    </div>
                    <p className="mt-1 break-words text-sm" dir="ltr">
                      {e.message}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-x-3 font-mono text-xs text-muted" dir="ltr">
                      {e.url && <span>{e.url}</span>}
                      {e.location && <span>{e.location}</span>}
                    </div>
                    <div className="mt-1 text-xs text-muted">
                      {t("lastSeen", { when: when(e.last_seen_at) })} · {t("firstSeen", { when: when(e.first_seen_at) })}
                      {e.user && ` · ${e.user.name}`}
                    </div>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => resolve.mutate(e.id)} loading={resolve.isPending && resolve.variables === e.id}>
                    {t("resolve")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="flex flex-col gap-3">
          <Link href="/support" className="block">
            <Card className="flex items-center gap-3 p-4 transition-colors hover:bg-surface-muted">
              <LifeBuoy className="size-5 text-primary" aria-hidden />
              <span className="flex-1 text-sm font-medium">{t("tickets")}</span>
              <span className={cx("text-lg font-semibold tabular-nums", data.tickets_open > 0 && "text-danger")}>{data.tickets_open}</span>
            </Card>
          </Link>
          <Card className="p-4 text-sm">
            <h2 className="mb-2 font-semibold">{t("app")}</h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
              {[
                ["Env", data.app.environment],
                ["PHP", data.app.php],
                ["Laravel", data.app.laravel],
                ["TZ", data.app.timezone],
                [t("diskFree"), data.app.disk_free != null ? formatBytes(data.app.disk_free) : "—"],
              ].map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-muted">{k}</dt>
                  <dd className="font-mono" dir="ltr">
                    {v}
                  </dd>
                </div>
              ))}
            </dl>
          </Card>
        </div>
      </div>
    </>
  );
}

function Check({ icon, title, ok, children }: { icon: ReactNode; title: string; ok: boolean; children: ReactNode }) {
  const t = useTranslations("system");
  return (
    <Card className={cx("flex flex-col gap-2 p-4", !ok && "border-danger/50 bg-danger-soft/40")}>
      <div className="flex items-center gap-2">
        <span className={ok ? "text-success" : "text-danger"} aria-hidden>
          {icon}
        </span>
        <span className="flex-1 font-semibold">{title}</span>
        {ok ? <CheckCircle2 className="size-4 text-success" aria-label={t("ok")} /> : <AlertTriangle className="size-4 text-danger" aria-label={t("problem")} />}
      </div>
      <div className="text-sm">{children}</div>
    </Card>
  );
}

