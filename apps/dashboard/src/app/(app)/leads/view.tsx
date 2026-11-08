"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Inbox } from "lucide-react";
import { useTranslations } from "next-intl";
import { Card, EmptyState, PageHeader, Select, Spinner } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { Lead, Paginated } from "@/lib/types";

const STATUSES = ["new", "contacted", "booked", "lost"] as const;

/** Booking requests from the public website (first slice of M-15 CRM). */
export function LeadsView() {
  const t = useTranslations();
  const { can, locale, branch } = useSession();
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["leads", branch?.id],
    queryFn: () => apiFetch<Paginated<Lead>>("/leads"),
    refetchInterval: 60_000,
  });
  const update = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) => apiFetch(`/leads/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["leads"] }),
  });

  return (
    <>
      <PageHeader title={t("leads.title")} />
      <Card className="overflow-x-auto">
        {isLoading ? (
          <Spinner />
        ) : !data?.data.length ? (
          <EmptyState icon={<Inbox className="size-8" />}>{t("common.empty")}</EmptyState>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                {["name", "phone", "service", "preferredDate", "message", "createdAt"].map((k) => (
                  <th key={k} className="px-4 py-3 text-start font-medium">
                    {t(`leads.${k}`)}
                  </th>
                ))}
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.data.map((lead) => (
                <tr key={lead.id}>
                  <td className="px-4 py-3 font-medium">{lead.name}</td>
                  <td className="px-4 py-3">
                    <a href={`tel:${lead.phone}`} dir="ltr" className="hover:underline">
                      {lead.phone}
                    </a>
                  </td>
                  <td className="px-4 py-3">{lead.service ?? "—"}</td>
                  <td className="px-4 py-3">{formatDate(lead.preferred_date, locale)}</td>
                  <td className="max-w-xs truncate px-4 py-3" title={lead.message ?? ""}>
                    {lead.message ?? "—"}
                  </td>
                  <td className="px-4 py-3 text-muted">{formatDate(lead.created_at, locale)}</td>
                  <td className="px-4 py-3">
                    <Select
                      value={lead.status}
                      disabled={!can("leads.manage")}
                      onChange={(e) => update.mutate({ id: lead.id, status: e.target.value })}
                      className="h-8 w-32"
                      aria-label={t("leads.source")}
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {t(`leads.status.${s}`)}
                        </option>
                      ))}
                    </Select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
