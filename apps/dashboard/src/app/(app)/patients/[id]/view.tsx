"use client";

import { useQuery } from "@tanstack/react-query";
import { CalendarPlus, Pencil, Phone, Printer, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { BookingDialog, type BookingDefaults } from "@/components/appointments/booking-dialog";
import { PatientAccount, usePatientLedger } from "@/components/billing/patient-account";
import { PatientFiles } from "@/components/files/patient-files";
import { PatientMessages } from "@/components/messages/patient-messages";
import { OrthoTab } from "@/components/ortho/ortho-tab";
import { PatientForm } from "@/components/patients/patient-form";
import { PrescriptionEditor } from "@/components/prescriptions/prescription-editor";
import { TreatmentTab } from "@/components/treatment/treatment-tab";
import { Badge, Button, Card, Dialog, EmptyState, Spinner, Tabs } from "@/components/ui";
import { VisitStatusBadge } from "@/components/visits/visit-status";
import { apiFetch } from "@/lib/api";
import { formatDate, formatDuration, formatMoney, formatTime, isoDate } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { Patient, Prescription, Visit } from "@/lib/types";

const TABS = ["overview", "treatment", "ortho", "account", "visits", "files", "prescriptions", "messages"] as const;
type Tab = (typeof TABS)[number];

export function PatientView() {
  const t = useTranslations();
  const { id } = useParams<{ id: string }>();
  const patientId = Number(id);
  const { can } = useSession();
  // ?tab=account lets other screens (follow-up alerts) open a tab directly.
  const requested = useSearchParams().get("tab");
  const [tab, setTab] = useState<Tab>(TABS.find((x) => x === requested) ?? "overview");
  const [editing, setEditing] = useState(false);
  const [booking, setBooking] = useState<BookingDefaults | null>(null);

  const { data: patient, isLoading } = useQuery({
    queryKey: ["patient", patientId],
    queryFn: () => apiFetch<Patient>(`/patients/${patientId}`),
  });

  if (isLoading || !patient) return <Spinner />;
  const allergies = patient.allergies ?? [];
  const diseases = patient.chronic_diseases ?? [];
  const answer = (v: boolean | null | undefined, extra?: string | null) =>
    v == null ? "—" : v ? [t("common.yes"), extra].filter(Boolean).join(" — ") : t("common.no");

  return (
    <>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold">{patient.full_name}</h1>
            <Badge tone="primary">{patient.file_number}</Badge>
            {can("billing.view") && <BalanceBadge patientId={patientId} />}
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-muted">
            {patient.age != null && <span>{t("common.years", { count: patient.age })}</span>}
            {patient.gender && <span>{t(`patients.${patient.gender}`)}</span>}
            <a href={`tel:${patient.phone}`} className="inline-flex items-center gap-1 hover:text-foreground" dir="ltr">
              <Phone className="size-3.5" />
              {patient.phone}
            </a>
          </p>
        </div>
        <div className="flex gap-2">
          {can("patients.update") && (
            <Button variant="secondary" onClick={() => setEditing(true)}>
              <Pencil className="size-4" />
              {t("common.edit")}
            </Button>
          )}
          {can("appointments.manage") && (
            <Button onClick={() => setBooking({ date: isoDate(), patient })}>
              <CalendarPlus className="size-4" />
              {t("appointments.new")}
            </Button>
          )}
        </div>
      </div>

      {allergies.length > 0 && (
        <div role="alert" className="mb-5 flex items-center gap-2 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
          <TriangleAlert className="size-5 shrink-0" />
          <strong>{t("patients.allergyWarning")}:</strong> {allergies.join("، ")}
        </div>
      )}

      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "overview", label: t("patients.tabs.overview") },
          ...(can("treatment.view") ? [{ id: "treatment" as const, label: t("patients.tabs.treatment") }, { id: "ortho" as const, label: t("patients.tabs.ortho") }] : []),
          ...(can("billing.view") ? [{ id: "account" as const, label: t("patients.tabs.account") }] : []),
          { id: "visits", label: `${t("patients.tabs.visits")} (${patient.visits_count ?? 0})` },
          ...(can("files.view") ? [{ id: "files" as const, label: `${t("patients.tabs.files")} (${patient.files_count ?? 0})` }] : []),
          ...(can("prescriptions.view") ? [{ id: "prescriptions" as const, label: `${t("patients.tabs.prescriptions")} (${patient.prescriptions_count ?? 0})` }] : []),
          ...(can("messages.view") ? [{ id: "messages" as const, label: t("patients.tabs.messages") }] : []),
        ]}
      />

      {tab === "overview" && (
        <Card className="grid gap-4 p-5 text-sm sm:grid-cols-2">
          <Info label={t("patients.referral")} value={patient.referral_source ? t(`patients.sources.${patient.referral_source}`) : "—"} />
          <Info label={t("patients.phoneAlt")} value={patient.phone_alt ?? "—"} ltr />
          <Info label={t("patients.occupation")} value={patient.occupation || "—"} />
          <Info label={t("patients.address")} value={patient.address || "—"} />
          <Info label={t("patients.diseases")} value={diseases.join("، ") || "—"} />
          <Info label={t("patients.allergies")} value={allergies.join("، ") || (patient.has_allergies ? t("common.yes") : t("patients.noAllergies"))} />
          <Info label={t("patients.intake.medications")} value={answer(patient.takes_medications, patient.current_medications)} />
          <Info label={t("patients.intake.surgery")} value={answer(patient.had_surgery)} />
          <Info label={t("patients.intake.complications")} value={answer(patient.had_complications)} />
          <Info
            label={t("patients.intake.regularDoctor")}
            value={answer(patient.has_regular_doctor, [patient.regular_doctor_name, patient.regular_doctor_phone].filter(Boolean).join(" · "))}
          />
          <Info label={t("patients.intake.dentistBefore")} value={answer(patient.visited_dentist_before)} />
          {patient.gender === "female" && <Info label={t("patients.intake.pregnant")} value={answer(patient.pregnant_or_nursing)} />}
          <Info label={t("patients.medicalNotes")} value={patient.medical_notes || "—"} wide />
          <Info label={t("patients.notes")} value={patient.notes || "—"} wide />
        </Card>
      )}
      {tab === "treatment" && <TreatmentTab patientId={patientId} />}
      {tab === "ortho" && <OrthoTab patientId={patientId} />}
      {tab === "account" && <PatientAccount patientId={patientId} />}
      {tab === "visits" && <PatientVisits patientId={patientId} />}
      {tab === "files" && <PatientFiles patientId={patientId} />}
      {tab === "prescriptions" && <PatientPrescriptions patientId={patientId} />}
      {tab === "messages" && <PatientMessages patient={patient} />}

      <Dialog open={editing} onClose={() => setEditing(false)} title={t("common.edit")} wide>
        <PatientForm patient={patient} onSaved={() => setEditing(false)} />
      </Dialog>
      <BookingDialog defaults={booking} onClose={() => setBooking(null)} />
    </>
  );
}

/** What the patient owes (red) or has prepaid (green), from the account ledger. */
function BalanceBadge({ patientId }: { patientId: number }) {
  const t = useTranslations("patients");
  const { locale } = useSession();
  const { data } = usePatientLedger(patientId);
  if (!data || (data.account.balance === 0 && data.account.credit === 0)) return null;
  return data.account.balance > 0 ? (
    <Badge tone="danger">{t("owes", { amount: formatMoney(data.account.balance, locale) })}</Badge>
  ) : (
    <Badge tone="success">{t("credit", { amount: formatMoney(data.account.credit, locale) })}</Badge>
  );
}

function Info({ label, value, wide, ltr }: { label: string; value: string; wide?: boolean; ltr?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-0.5 whitespace-pre-line" dir={ltr ? "ltr" : undefined}>
        {value}
      </div>
    </div>
  );
}

function PatientVisits({ patientId }: { patientId: number }) {
  const t = useTranslations();
  const { locale, branch } = useSession();
  const { data, isLoading } = useQuery({
    queryKey: ["visits", branch?.id, "patient", patientId],
    queryFn: () => apiFetch<Visit[]>(`/visits?patient_id=${patientId}`),
  });
  if (isLoading) return <Spinner />;
  if (!data?.length) return <EmptyState>{t("common.empty")}</EmptyState>;
  return (
    <Card className="divide-y divide-border">
      {[...data].reverse().map((v) => (
        <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
          <div>
            <div className="font-medium">
              {formatDate(v.arrived_at, locale)} · {formatTime(v.arrived_at, locale)}
            </div>
            <div className="text-xs text-muted">
              {v.doctor.name} · {v.clinic.name}
              {v.started_at && ` · ${t("visits.wait")}: ${t("common.minutes", { count: formatDuration(v.wait_seconds) ?? 0 })}`}
            </div>
          </div>
          <VisitStatusBadge status={v.status} />
        </div>
      ))}
    </Card>
  );
}

function PatientPrescriptions({ patientId }: { patientId: number }) {
  const t = useTranslations();
  const { can, locale } = useSession();
  const [writing, setWriting] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ["prescriptions", patientId],
    queryFn: () => apiFetch<Prescription[]>(`/patients/${patientId}/prescriptions`),
  });

  return (
    <div>
      {can("prescriptions.create") && (
        <div className="mb-4 flex justify-end">
          <Button size="sm" onClick={() => setWriting(true)}>
            {t("prescriptions.new")}
          </Button>
        </div>
      )}
      {isLoading ? (
        <Spinner />
      ) : !data?.length ? (
        <EmptyState>{t("common.empty")}</EmptyState>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.map((p) => (
            <Card key={p.id} className="p-4 text-sm">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-medium">
                  {formatDate(p.created_at, locale)} · {t("prescriptions.issuedBy", { name: p.doctor.name.replace(/^د\.\s*/, "") })}
                </span>
                <Link href={`/print/prescriptions/${p.id}`} target="_blank" className="inline-flex items-center gap-1 text-primary hover:underline">
                  <Printer className="size-4" />
                  {t("common.print")}
                </Link>
              </div>
              <ul className="list-inside list-decimal space-y-1" dir="ltr">
                {p.items.map((i, idx) => (
                  <li key={idx}>
                    <span className="font-medium">{i.drug_name}</span>
                    <span className="text-muted" dir="rtl">
                      {" "}
                      — {[i.dose, i.frequency, i.duration].filter(Boolean).join(" · ")}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
      <Dialog open={writing} onClose={() => setWriting(false)} title={t("prescriptions.new")} wide>
        <PrescriptionEditor
          patientId={patientId}
          onIssued={(p) => {
            setWriting(false);
            window.open(`/print/prescriptions/${p.id}`, "_blank");
          }}
        />
      </Dialog>
    </div>
  );
}
