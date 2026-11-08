"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Button, Card, PageHeader, Spinner } from "@/components/ui";
import { apiFetch, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { RolesMatrix } from "@/lib/types";

/** Permission matrix: rows are permissions, columns are roles. Only the owner can edit. */
export function RolesView() {
  const t = useTranslations();
  const { hasRole } = useSession();
  const queryClient = useQueryClient();
  const editable = hasRole("owner");
  const { data, isLoading } = useQuery({ queryKey: ["roles"], queryFn: () => apiFetch<RolesMatrix>("/settings/roles") });
  // Unsaved edits per role; absent means "as loaded".
  const [draft, setDraft] = useState<Record<string, string[]>>({});

  const save = useMutation({
    mutationFn: (role: string) => apiFetch<RolesMatrix>(`/settings/roles/${role}`, { method: "PUT", body: JSON.stringify({ permissions: draft[role] }) }),
    onSuccess: (matrix, role) => {
      queryClient.setQueryData(["roles"], matrix);
      queryClient.invalidateQueries({ queryKey: ["me"] });
      setDraft((d) => Object.fromEntries(Object.entries(d).filter(([name]) => name !== role)));
      toast.success(t("settings.roles.saved", { role: t(`roles.${role}`) }));
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t("common.error")),
  });

  if (isLoading || !data) return <Spinner />;

  const current = (role: string) => draft[role] ?? data.roles.find((r) => r.name === role)?.permissions ?? [];
  const toggle = (role: string, permission: string) =>
    setDraft((d) => {
      const list = current(role);
      return { ...d, [role]: list.includes(permission) ? list.filter((p) => p !== permission) : [...list, permission] };
    });

  return (
    <>
      <PageHeader title={t("settings.tabs.roles")}>
        <p className="mt-1 text-sm text-muted">{t("settings.roles.hint")}</p>
      </PageHeader>
      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 border-b border-border bg-surface text-xs">
            <tr>
              <th className="px-4 py-3 text-start font-medium text-muted">{t("settings.roles.permission")}</th>
              {data.roles.map((r) => (
                <th key={r.name} className="px-3 py-3 text-center font-semibold">
                  <span className="inline-flex items-center gap-1">
                    {r.locked && <Lock className="size-3 text-muted" aria-hidden />}
                    {t(`roles.${r.name}`)}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {data.permissions.map((p) => (
              <tr key={p} className="hover:bg-surface-muted/60">
                <th scope="row" className="px-4 py-2.5 text-start font-normal">
                  {t(`settings.roles.labels.${p}`)}
                </th>
                {data.roles.map((r) => (
                  <td key={r.name} className="px-3 py-2.5 text-center">
                    <input
                      type="checkbox"
                      checked={r.locked || current(r.name).includes(p)}
                      disabled={!editable || r.locked}
                      onChange={() => toggle(r.name, p)}
                      aria-label={`${t(`roles.${r.name}`)}: ${t(`settings.roles.labels.${p}`)}`}
                      className="size-4 accent-[var(--primary)] disabled:opacity-60"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {editable && (
            <tfoot className="border-t border-border">
              <tr>
                <td />
                {data.roles.map((r) => (
                  <td key={r.name} className="px-2 py-3 text-center">
                    {!r.locked && (
                      <Button size="sm" disabled={!draft[r.name]} loading={save.isPending && save.variables === r.name} onClick={() => save.mutate(r.name)}>
                        {t("common.save")}
                      </Button>
                    )}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </Card>
    </>
  );
}
