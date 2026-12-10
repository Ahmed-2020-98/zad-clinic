"use client";

import { useQuery } from "@tanstack/react-query";
import { Info, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useDeferredValue, useState } from "react";
import { MessageList } from "@/components/messages/message-list";
import { Button, Card, Input, PageHeader, Select, Spinner, Tabs } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { MessagePage, MessageStatus } from "@/lib/types";

const KINDS = ["booking_confirmation", "reminder", "welcome", "aftercare", "review_request", "survey", "followup", "installment_overdue"] as const;
type Filter = "all" | MessageStatus;

/** M-13: the branch's outbox and message history. */
export function MessagesView() {
  const t = useTranslations();
  const { branch } = useSession();
  const [status, setStatus] = useState<Filter>("all");
  const [kind, setKind] = useState("");
  const [q, setQ] = useState("");
  const [pages, setPages] = useState(1);
  const search = useDeferredValue(q.trim());

  const params = new URLSearchParams();
  if (status !== "all") params.set("status", status);
  if (kind) params.set("kind", kind);
  if (search.length >= 2) params.set("q", search);

  const query = useQuery({
    queryKey: ["messages", branch?.id, params.toString(), pages],
    queryFn: async () => {
      const all = await Promise.all(Array.from({ length: pages }, (_, i) => apiFetch<MessagePage>(`/messages?${params}&page=${i + 1}`)));
      return { ...all[all.length - 1], data: all.flatMap((p) => p.data) };
    },
    placeholderData: (prev) => prev,
    refetchInterval: 30_000,
  });
  const counts = query.data?.counts ?? {};
  const total = Object.values(counts).reduce((a, b) => a + (b ?? 0), 0);
  // Say so only while messages do not reach patients: sending is off, or the number is not linked.
  const whatsapp = query.data?.whatsapp;
  const notice = !whatsapp
    ? null
    : whatsapp.channel === "log"
      ? t("messages.logNotice")
      : whatsapp.channel === "wawp" && whatsapp.session !== "WORKING"
        ? t("messages.notLinkedNotice", { status: whatsapp.session ?? "" })
        : null;
  const tab = (id: Filter) => ({ id, label: `${id === "all" ? t("common.all") : t(`messages.statuses.${id}`)} (${id === "all" ? total : (counts[id] ?? 0)})` });

  return (
    <>
      <PageHeader title={t("messages.title")}>
        <p className="text-sm text-muted">{t("messages.intro")}</p>
      </PageHeader>

      {notice && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2.5 text-sm text-warning" role="note">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          {notice}
        </div>
      )}

      <Tabs<Filter>
        tabs={[tab("all"), tab("scheduled"), tab("sent"), tab("failed"), tab("cancelled"), tab("skipped")]}
        value={status}
        onChange={(v) => {
          setStatus(v);
          setPages(1);
        }}
      />

      <div className="mb-4 flex flex-wrap gap-2">
        <label className="relative min-w-56 flex-1">
          <span className="sr-only">{t("messages.search")}</span>
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("messages.search")} className="ps-9" type="search" />
        </label>
        <Select value={kind} onChange={(e) => setKind(e.target.value)} aria-label={t("messages.kind")} className="w-auto">
          <option value="">{t("messages.allKinds")}</option>
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`messages.groups.${k}`)}
            </option>
          ))}
        </Select>
      </div>

      <Card className={query.isFetching && !query.isLoading ? "opacity-80 transition-opacity" : undefined}>
        {query.isLoading || !query.data ? <Spinner /> : <MessageList messages={query.data.data} />}
      </Card>
      {query.data && query.data.meta.last_page > pages && (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" onClick={() => setPages((p) => p + 1)} loading={query.isFetching}>
            {t("messages.more")}
          </Button>
        </div>
      )}
    </>
  );
}
