"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlarmClock, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { apiFetch, ApiError } from "@/lib/api";
import { formatDate, isoDate } from "@/lib/format";
import { fieldErrors } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { OrthoCase, OrthoRecord } from "@/lib/types";
import { Badge, Button, Card, cx, Dialog, EmptyState, Field, Input, Select, Spinner, Textarea } from "../ui";

// From the proposal: round 12/14/16/18 and rectangular 16×22 up to 19×25.
const WIRES = ["12", "14", "16", "18", "16x22", "17x25", "18x25", "19x25"];
const APPLIANCES = ["fixed_metal", "fixed_ceramic", "clear_aligners", "removable", "other"] as const;
const STATUSES = ["active", "retention", "completed", "discontinued"] as const;
const STATUS_TONE = { active: "primary", retention: "accent", completed: "success", discontinued: "neutral" } as const;

const wireLabel = (w: string) => (w.includes("x") ? `.0${w.replace("x", " × .0")}` : `.0${w}`);

export function OrthoTab({ patientId }: { patientId: number }) {
  const t = useTranslations();
  const { can } = useSession();
  const [starting, setStarting] = useState(false);
  const { data: cases, isLoading } = useQuery({ queryKey: ["ortho", patientId], queryFn: () => apiFetch<OrthoCase[]>(`/patients/${patientId}/ortho`) });

  if (isLoading || !cases) return <Spinner />;
  const hasOpen = cases.some((c) => c.status === "active" || c.status === "retention");

  return (
    <div className="flex flex-col gap-5">
      {can("ortho.manage") && !hasOpen && (
        <div className="flex justify-end">
          <Button onClick={() => setStarting(true)}>
            <Plus className="size-4" />
            {t("ortho.new")}
          </Button>
        </div>
      )}
      {cases.length === 0 ? (
        <Card>
          <EmptyState>{t("ortho.none")}</EmptyState>
        </Card>
      ) : (
        cases.map((c) => <CaseCard key={c.id} orthoCase={c} patientId={patientId} />)
      )}
      <Dialog open={starting} onClose={() => setStarting(false)} title={t("ortho.new")}>
        {starting && <StartForm patientId={patientId} onDone={() => setStarting(false)} />}
      </Dialog>
    </div>
  );
}

function CaseCard({ orthoCase: c, patientId }: { orthoCase: OrthoCase; patientId: number }) {
  const t = useTranslations();
  const { can, locale } = useSession();
  const queryClient = useQueryClient();
  const [recording, setRecording] = useState(false);
  const open = c.status === "active" || c.status === "retention";

  const setStatus = useMutation({
    mutationFn: (status: string) => apiFetch(`/ortho-cases/${c.id}`, { method: "PATCH", body: JSON.stringify({ status }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ortho", patientId] }),
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t("common.error")),
  });

  const byArch = (arch: "upper" | "lower") => c.records.filter((r) => r.arch === arch);

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">{t(`ortho.appliances.${c.appliance}`)}</h2>
            <Badge tone={STATUS_TONE[c.status]}>{t(`ortho.status.${c.status}`)}</Badge>
          </div>
          <p className="mt-1 text-sm text-muted">
            {c.doctor.name} · {t("ortho.startedOn")} {formatDate(c.started_on, locale)}
            {c.ended_on && ` → ${formatDate(c.ended_on, locale)}`}
          </p>
        </div>
        {can("ortho.manage") && (
          <div className="flex flex-wrap gap-2">
            {open && (
              <Button size="sm" onClick={() => setRecording(true)}>
                <Plus className="size-4" />
                {t("ortho.record")}
              </Button>
            )}
            <Select
              aria-label={t("ortho.closeAs")}
              value={c.status}
              onChange={(e) => setStatus.mutate(e.target.value)}
              className="h-8 w-40"
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t(`ortho.status.${s}`)}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>

      {open && (
        <div
          role={c.overdue ? "alert" : undefined}
          className={cx(
            "mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg px-3 py-2 text-sm",
            c.overdue ? "bg-danger-soft text-danger" : "bg-surface-muted text-muted",
          )}
        >
          <AlarmClock className="size-4" />
          {c.overdue ? t("ortho.overdue", { days: c.days_since_contact }) : t("ortho.lastContact", { days: c.days_since_contact })}
          {c.next_appointment_at && <span>{t("ortho.nextAppointment", { date: formatDate(c.next_appointment_at, locale) })}</span>}
        </div>
      )}

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {(["upper", "lower"] as const).map((arch) => (
          <div key={arch}>
            <h3 className="mb-2 text-sm font-semibold">{t(`treatment.archNames.${arch}`)}</h3>
            {byArch(arch).length === 0 ? (
              <p className="text-sm text-muted">—</p>
            ) : (
              <ol className="relative flex flex-col gap-3 border-s-2 border-border ps-4">
                {byArch(arch).map((r) => (
                  <RecordRow key={r.id} record={r} />
                ))}
              </ol>
            )}
          </div>
        ))}
      </div>
      {c.notes && <p className="mt-4 whitespace-pre-line text-sm text-muted">{c.notes}</p>}

      <Dialog open={recording} onClose={() => setRecording(false)} title={t("ortho.record")}>
        {recording && <RecordForm orthoCase={c} patientId={patientId} onDone={() => setRecording(false)} />}
      </Dialog>
    </Card>
  );
}

function RecordRow({ record: r }: { record: OrthoRecord }) {
  const t = useTranslations();
  const { locale } = useSession();
  return (
    <li className="relative">
      <span className="absolute -start-[1.4rem] top-1.5 size-2.5 rounded-full bg-primary ring-4 ring-surface" aria-hidden />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold">
          {t("ortho.stage")} {r.stage}
        </span>
        {r.wire_size && (
          <span className="rounded bg-surface-muted px-1.5 text-xs font-semibold tabular-nums" dir="ltr">
            {wireLabel(r.wire_size)} {r.wire_material ? t(`ortho.materials.${r.wire_material}`) : ""}
          </span>
        )}
        <span className="text-xs text-muted">
          {formatDate(r.recorded_on, locale)} · {r.recorder.name}
        </span>
      </div>
      {r.notes && <p className="mt-0.5 text-xs text-muted">{r.notes}</p>}
    </li>
  );
}

function StartForm({ patientId, onDone }: { patientId: number; onDone: () => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: (body: object) => apiFetch(`/patients/${patientId}/ortho`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ortho", patientId] });
      onDone();
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    save.mutate({ appliance: f.get("appliance"), started_on: f.get("started_on"), notes: f.get("notes") || null });
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field label={t("ortho.appliance")} error={errors.appliance}>
        <Select name="appliance" defaultValue="fixed_metal">
          {APPLIANCES.map((a) => (
            <option key={a} value={a}>
              {t(`ortho.appliances.${a}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("ortho.startedOn")} error={errors.started_on}>
        <Input name="started_on" type="date" required defaultValue={isoDate()} max={isoDate()} dir="ltr" />
      </Field>
      {errors.doctor_id && <p className="text-sm text-danger sm:col-span-2">{errors.doctor_id}</p>}
      <Field label={t("billing.notes")} className="sm:col-span-2">
        <Textarea name="notes" />
      </Field>
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" loading={save.isPending}>
          {t("ortho.new")}
        </Button>
      </div>
    </form>
  );
}

function RecordForm({ orthoCase, patientId, onDone }: { orthoCase: OrthoCase; patientId: number; onDone: () => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [arch, setArch] = useState<"upper" | "lower">("upper");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const nextStage = (Math.max(0, ...orthoCase.records.filter((r) => r.arch === arch).map((r) => r.stage)) || 0) + 1;

  const save = useMutation({
    mutationFn: (body: object) => apiFetch(`/ortho-cases/${orthoCase.id}/records`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ortho", patientId] });
      toast.success(t("common.saved"));
      onDone();
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const wire = f.get("wire_size") || null;
    save.mutate({
      arch,
      stage: Number(f.get("stage")),
      wire_size: wire,
      wire_material: wire ? f.get("wire_material") : null,
      recorded_on: f.get("recorded_on"),
      notes: f.get("notes") || null,
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field label={t("ortho.arch")}>
        <Select value={arch} onChange={(e) => setArch(e.target.value as "upper" | "lower")}>
          <option value="upper">{t("treatment.archNames.upper")}</option>
          <option value="lower">{t("treatment.archNames.lower")}</option>
        </Select>
      </Field>
      <Field label={t("ortho.stage")} error={errors.stage}>
        <Input key={arch} name="stage" type="number" min={1} max={50} required defaultValue={nextStage} dir="ltr" />
      </Field>
      <Field label={t("ortho.wire")} error={errors.wire_size}>
        <Select name="wire_size" defaultValue="" dir="ltr">
          <option value="">—</option>
          {WIRES.map((w) => (
            <option key={w} value={w}>
              {wireLabel(w)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("ortho.material")} error={errors.wire_material}>
        <Select name="wire_material" defaultValue="niti">
          <option value="niti">{t("ortho.materials.niti")}</option>
          <option value="ss">{t("ortho.materials.ss")}</option>
        </Select>
      </Field>
      <Field label={t("billing.date")}>
        <Input name="recorded_on" type="date" defaultValue={isoDate()} max={isoDate()} dir="ltr" />
      </Field>
      <Field label={t("billing.notes")} className="sm:col-span-2">
        <Textarea name="notes" className="min-h-16" />
      </Field>
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" loading={save.isPending}>
          {t("ortho.record")}
        </Button>
      </div>
    </form>
  );
}
