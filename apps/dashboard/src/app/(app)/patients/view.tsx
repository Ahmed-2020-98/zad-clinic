"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useDeferredValue, useState } from "react";
import { PatientForm } from "@/components/patients/patient-form";
import { Badge, Button, Card, Dialog, EmptyState, Input, PageHeader, Spinner } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { Paginated, Patient } from "@/lib/types";

export function PatientsView() {
  const t = useTranslations();
  const router = useRouter();
  const { can } = useSession();
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const q = useDeferredValue(term.trim());

  const { data, isLoading } = useQuery({
    queryKey: ["patients", q, page],
    queryFn: () => apiFetch<Paginated<Patient>>(`/patients?page=${page}&q=${encodeURIComponent(q)}`),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title={t("patients.title")}
        actions={
          can("patients.create") && (
            <Button onClick={() => setCreating(true)}>
              <UserPlus className="size-4" />
              {t("patients.new")}
            </Button>
          )
        }
      />
      <div className="relative mb-4 max-w-md">
        <Search className="pointer-events-none absolute start-3 top-3 size-4 text-muted" />
        <Input
          value={term}
          onChange={(e) => {
            setTerm(e.target.value);
            setPage(1);
          }}
          placeholder={t("patients.searchHint")}
          className="ps-9"
          type="search"
        />
      </div>
      <Card className="overflow-x-auto">
        {isLoading ? (
          <Spinner />
        ) : !data?.data.length ? (
          <EmptyState icon={<Users className="size-8" />}>{t("common.empty")}</EmptyState>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                <th className="px-4 py-3 text-start font-medium">{t("patients.fileNumber")}</th>
                <th className="px-4 py-3 text-start font-medium">{t("patients.fullName")}</th>
                <th className="px-4 py-3 text-start font-medium">{t("patients.phone")}</th>
                <th className="px-4 py-3 text-start font-medium">{t("patients.age")}</th>
                <th className="px-4 py-3 text-start font-medium">{t("patients.allergies")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.data.map((p) => (
                <tr key={p.id} className="cursor-pointer hover:bg-surface-muted" onClick={() => router.push(`/patients/${p.id}`)}>
                  <td className="px-4 py-3 font-mono text-xs">{p.file_number}</td>
                  <td className="px-4 py-3 font-medium">
                    <Link href={`/patients/${p.id}`} onClick={(e) => e.stopPropagation()}>
                      {p.full_name}
                    </Link>
                  </td>
                  <td className="px-4 py-3" dir="ltr">
                    <span className="block text-end rtl:text-start">{p.phone}</span>
                  </td>
                  <td className="px-4 py-3">{p.age ?? "—"}</td>
                  <td className="px-4 py-3">{p.allergies?.length ? <Badge tone="danger">{p.allergies.join("، ")}</Badge> : "—"}</td>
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
      <Dialog open={creating} onClose={() => setCreating(false)} title={t("patients.new")} wide>
        <PatientForm onSaved={(p) => router.push(`/patients/${p.id}`)} />
      </Dialog>
    </>
  );
}
