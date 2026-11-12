"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LifeBuoy, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { ReportDialog } from "@/components/support/report-dialog";
import { Badge, Button, Card, EmptyState, PageHeader, Select, Spinner, Tabs, Textarea } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { SupportList, SupportStatus, SupportTicket } from "@/lib/types";

const STATUSES: SupportStatus[] = ["open", "in_progress", "done"];
const TONE = { open: "danger", in_progress: "warning", done: "success" } as const;

/** P9: staff see their own reports and the replies; the owner and admin see and answer everyone's. */
export function SupportView() {
  const t = useTranslations("support");
  const { can } = useSession();
  const manager = can("support.manage");
  const [status, setStatus] = useState<SupportStatus | "all">(manager ? "open" : "all");
  const [reporting, setReporting] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ["support", status],
    queryFn: () => apiFetch<SupportList>(`/support-tickets${status === "all" ? "" : `?status=${status}`}`),
    placeholderData: (p) => p,
  });

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          <Button onClick={() => setReporting(true)}>
            <Plus className="size-4" />
            {t("new")}
          </Button>
        }
      >
        <p className="text-sm text-muted">{manager ? t("introManager") : t("intro")}</p>
      </PageHeader>

      <Tabs<SupportStatus | "all">
        value={status}
        onChange={setStatus}
        tabs={[
          ...STATUSES.map((s) => ({ id: s, label: `${t(`statuses.${s}`)}${data?.counts[s] ? ` (${data.counts[s]})` : ""}` })),
          { id: "all" as const, label: t("all") },
        ]}
      />

      {isLoading || !data ? (
        <Spinner />
      ) : data.data.length === 0 ? (
        <Card>
          <EmptyState icon={<LifeBuoy className="size-8" />}>{t("empty")}</EmptyState>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {data.data.map((ticket) => (
            <TicketCard key={ticket.id} ticket={ticket} manager={manager} />
          ))}
        </div>
      )}

      <ReportDialog open={reporting} onClose={() => setReporting(false)} />
    </>
  );
}

function TicketCard({ ticket, manager }: { ticket: SupportTicket; manager: boolean }) {
  const t = useTranslations("support");
  const tc = useTranslations("common");
  const { locale } = useSession();
  const queryClient = useQueryClient();
  const [reply, setReply] = useState(ticket.reply ?? "");
  const save = useMutation({
    mutationFn: (body: object) => apiFetch<SupportTicket>(`/support-tickets/${ticket.id}`, { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["support"] });
      toast.success(tc("saved"));
    },
    onError: () => toast.error(tc("error")),
  });
  const branch = ticket.branch ? (locale === "ar" ? ticket.branch.name_ar : ticket.branch.name_en) : null;

  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={TONE[ticket.status]}>{t(`statuses.${ticket.status}`)}</Badge>
        <Badge>{t(`kinds.${ticket.kind}`)}</Badge>
        <span className="text-sm font-medium">{t("from", { name: ticket.user.name })}</span>
        {branch && <span className="text-xs text-muted">· {branch}</span>}
        <span className="ms-auto text-xs text-muted tabular-nums">{formatDateTime(ticket.created_at, locale)}</span>
      </div>
      <p className="whitespace-pre-wrap text-sm">{ticket.message}</p>
      {ticket.page && (
        <div className="text-xs text-muted">
          {t("page")}:{" "}
          <span dir="ltr" className="font-mono">
            {ticket.page}
          </span>
        </div>
      )}

      {manager ? (
        <div className="flex flex-col gap-2 border-t border-border pt-3">
          <Textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={2} placeholder={t("replyPlaceholder")} aria-label={t("reply")} />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Select
              value={ticket.status}
              onChange={(e) => save.mutate({ status: e.target.value })}
              className="w-auto"
              aria-label={t("status")}
              disabled={save.isPending}
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t(`statuses.${s}`)}
                </option>
              ))}
            </Select>
            <Button variant="secondary" onClick={() => save.mutate({ reply: reply.trim() || null })} loading={save.isPending} disabled={(ticket.reply ?? "") === reply}>
              {t("saveReply")}
            </Button>
          </div>
        </div>
      ) : (
        ticket.reply && (
          <div className="rounded-lg bg-primary/5 p-3 text-sm">
            <div className="mb-1 text-xs font-medium text-primary">{t("repliedBy", { name: ticket.replier?.name ?? "" })}</div>
            <p className="whitespace-pre-wrap">{ticket.reply}</p>
          </div>
        )
      )}
    </Card>
  );
}
