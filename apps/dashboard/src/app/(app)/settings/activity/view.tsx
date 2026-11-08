"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select, Spinner } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { ActivityEntry, Paginated } from "@/lib/types";

const HIDDEN_FIELDS = new Set(["updated_at", "created_at", "password", "remember_token", "two_factor_secret"]);

/** "field: old → new" lines from an activity entry, skipping noise. */
function describeChanges(entry: ActivityEntry): string[] {
  const attrs = entry.changes?.attributes ?? {};
  const old = entry.changes?.old ?? {};
  const fmt = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v));
  const lines = Object.keys(attrs)
    .filter((k) => !HIDDEN_FIELDS.has(k))
    .map((k) => (k in old ? `${k}: ${fmt(old[k])} → ${fmt(attrs[k])}` : `${k}: ${fmt(attrs[k])}`));
  if (lines.length) return lines;
  return Object.entries(entry.properties ?? {})
    .filter(([k]) => !HIDDEN_FIELDS.has(k))
    .map(([k, v]) => `${k}: ${fmt(v)}`);
}

export function ActivityView() {
  const t = useTranslations();
  const { locale } = useSession();
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ log: "", from: "", to: "" });

  const { data: logs = [] } = useQuery({ queryKey: ["activity", "logs"], queryFn: () => apiFetch<string[]>("/activity/logs") });
  const query = new URLSearchParams({ page: String(page), ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) });
  const { data, isLoading } = useQuery({
    queryKey: ["activity", query.toString()],
    queryFn: () => apiFetch<Paginated<ActivityEntry>>(`/activity?${query}`),
    placeholderData: keepPreviousData,
  });

  const label = (group: "events" | "subjects", key: string) => (t.has(`settings.activity.${group}.${key}`) ? t(`settings.activity.${group}.${key}`) : key);
  const setFilter = (key: keyof typeof filters, value: string) => {
    setFilters((f) => ({ ...f, [key]: value }));
    setPage(1);
  };

  return (
    <>
      <PageHeader title={t("settings.tabs.activity")} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Field label={t("settings.activity.log")}>
          <Select value={filters.log} onChange={(e) => setFilter("log", e.target.value)}>
            <option value="">{t("common.all")}</option>
            {logs.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("common.from")}>
          <Input type="date" value={filters.from} onChange={(e) => setFilter("from", e.target.value)} dir="ltr" />
        </Field>
        <Field label={t("common.to")}>
          <Input type="date" value={filters.to} onChange={(e) => setFilter("to", e.target.value)} dir="ltr" />
        </Field>
      </div>
      <Card className="overflow-x-auto">
        {isLoading ? (
          <Spinner />
        ) : !data?.data.length ? (
          <EmptyState icon={<History className="size-8" />}>{t("common.empty")}</EmptyState>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                {["when", "who", "what", "on", "details"].map((k) => (
                  <th key={k} className="px-4 py-3 text-start font-medium">
                    {t(`settings.activity.${k}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border align-top">
              {data.data.map((a) => (
                <tr key={a.id}>
                  <td className="whitespace-nowrap px-4 py-3 text-muted">
                    {new Date(a.created_at).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "short", timeStyle: "short" })}
                  </td>
                  <td className="px-4 py-3">{a.causer?.name ?? t("settings.activity.system")}</td>
                  <td className="px-4 py-3 font-medium">{label("events", a.event)}</td>
                  <td className="whitespace-nowrap px-4 py-3">{a.subject_type ? `${label("subjects", a.subject_type)} #${a.subject_id}` : "—"}</td>
                  <td className="px-4 py-3">
                    <ul className="space-y-0.5 font-mono text-xs text-muted" dir="ltr">
                      {describeChanges(a)
                        .slice(0, 6)
                        .map((line) => (
                          <li key={line} className="max-w-md truncate" title={line}>
                            {line}
                          </li>
                        ))}
                    </ul>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      {data && data.last_page > 1 && (
        <div className="mt-4 flex items-center justify-center gap-2 text-sm">
          <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            {t("common.previous")}
          </Button>
          <span className="text-muted">
            {data.current_page} / {data.last_page}
          </span>
          <Button variant="secondary" size="sm" disabled={page >= data.last_page} onClick={() => setPage((p) => p + 1)}>
            {t("common.next")}
          </Button>
        </div>
      )}
    </>
  );
}
