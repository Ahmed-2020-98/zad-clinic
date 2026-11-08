"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select, Spinner } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { fieldErrors } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { Shift, StaffUser } from "@/lib/types";

// Egyptian working week starts on Saturday.
const WEEK = [6, 0, 1, 2, 3, 4, 5];

export function SchedulesView() {
  const t = useTranslations();
  const { locale } = useSession();
  const queryClient = useQueryClient();
  const [doctorId, setDoctorId] = useState<number | null>(null);
  const days = t.raw("settings.schedules.days") as string[];

  const { data: doctors = [] } = useQuery({ queryKey: ["users", "doctors"], queryFn: () => apiFetch<StaffUser[]>("/users?role=doctor") });
  const activeDoctors = doctors.filter((d) => d.is_active);
  const doctor = activeDoctors.find((d) => d.id === doctorId) ?? activeDoctors[0] ?? null;

  const { data: shifts = [], isLoading } = useQuery({
    queryKey: ["schedules", doctor?.id],
    queryFn: () => apiFetch<Shift[]>(`/schedules?doctor_id=${doctor!.id}`),
    enabled: !!doctor,
  });

  const remove = useMutation({
    mutationFn: (id: number) => apiFetch(`/schedules/${id}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["schedules"] }),
  });

  const branchName = (s: Shift) => (locale === "ar" ? s.branch.name_ar : s.branch.name_en);

  return (
    <>
      <PageHeader title={t("settings.tabs.schedules")} />

      <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
        <Card className="h-fit p-2">
          {activeDoctors.length === 0 ? (
            <EmptyState>{t("common.empty")}</EmptyState>
          ) : (
            <ul role="listbox" aria-label={t("settings.schedules.doctor")}>
              {activeDoctors.map((d) => (
                <li key={d.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={doctor?.id === d.id}
                    onClick={() => setDoctorId(d.id)}
                    className={`w-full rounded-lg px-3 py-2.5 text-start text-sm ${doctor?.id === d.id ? "bg-primary text-primary-foreground" : "hover:bg-surface-muted"}`}
                  >
                    {d.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {doctor && (
          <div className="flex flex-col gap-6">
            <Card className="p-5">
              <h2 className="mb-4 flex items-center gap-2 font-semibold">
                <CalendarClock className="size-5 text-primary" />
                {doctor.name}
              </h2>
              {isLoading ? (
                <Spinner />
              ) : (
                <ol className="divide-y divide-border">
                  {WEEK.map((day) => {
                    const list = shifts.filter((s) => s.weekday === day);
                    return (
                      <li key={day} className="flex flex-wrap items-center gap-3 py-3">
                        <span className="w-24 text-sm font-medium">{days[day]}</span>
                        {list.length === 0 ? (
                          <span className="text-sm text-muted">—</span>
                        ) : (
                          list.map((s) => (
                            <span key={s.id} className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-muted py-1 pe-1 ps-3 text-sm">
                              <span dir="ltr">
                                {s.starts_at.slice(0, 5)}–{s.ends_at.slice(0, 5)}
                              </span>
                              <span className="text-muted">
                                · {branchName(s)}
                                {s.clinic ? ` · ${s.clinic.name}` : ""}
                              </span>
                              <button
                                type="button"
                                onClick={() => remove.mutate(s.id)}
                                className="grid size-7 place-items-center rounded-full text-danger hover:bg-danger-soft"
                                aria-label={`${t("common.delete")} ${days[day]} ${s.starts_at.slice(0, 5)}`}
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            </span>
                          ))
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}
            </Card>
            <ShiftForm doctor={doctor} />
          </div>
        )}
      </div>
    </>
  );
}

function ShiftForm({ doctor }: { doctor: StaffUser }) {
  const t = useTranslations();
  const { user, locale } = useSession();
  const queryClient = useQueryClient();
  const days = t.raw("settings.schedules.days") as string[];
  const [branchId, setBranchId] = useState<number>(doctor.branches[0]?.id ?? 0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const clinics = user?.branches.find((b) => b.id === branchId)?.clinics ?? [];

  const add = useMutation({
    mutationFn: (body: Record<string, unknown>) => apiFetch("/schedules", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["schedules"] });
      toast.success(t("common.saved"));
      setErrors({});
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    add.mutate({
      user_id: doctor.id,
      branch_id: branchId,
      clinic_id: f.get("clinic_id") ? Number(f.get("clinic_id")) : null,
      weekday: Number(f.get("weekday")),
      starts_at: f.get("starts_at"),
      ends_at: f.get("ends_at"),
    });
  }

  if (doctor.branches.length === 0) return null;

  return (
    <Card className="p-5">
      <h3 className="mb-4 font-semibold">{t("settings.schedules.add")}</h3>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Field label={t("settings.schedules.day")}>
          <Select name="weekday" defaultValue={0}>
            {WEEK.map((d) => (
              <option key={d} value={d}>
                {days[d]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("settings.schedules.branch")} error={errors.branch_id}>
          <Select value={branchId} onChange={(e) => setBranchId(Number(e.target.value))}>
            {doctor.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {locale === "ar" ? b.name_ar : b.name_en}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("settings.schedules.clinic")} error={errors.clinic_id}>
          <Select name="clinic_id" defaultValue="">
            <option value="">{t("settings.schedules.anyClinic")}</option>
            {clinics.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("common.from")} error={errors.starts_at}>
          <Input name="starts_at" type="time" step={900} defaultValue="10:00" required dir="ltr" />
        </Field>
        <Field label={t("common.to")} error={errors.ends_at}>
          <Input name="ends_at" type="time" step={900} defaultValue="16:00" required dir="ltr" />
        </Field>
        <div className="flex justify-end sm:col-span-2 lg:col-span-5">
          <Button type="submit" loading={add.isPending}>
            <Plus className="size-4" />
            {t("settings.schedules.add")}
          </Button>
        </div>
      </form>
    </Card>
  );
}
