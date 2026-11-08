"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BellOff, DoorOpen, LogOut, Stethoscope, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button, Card, EmptyState, PageHeader, Spinner } from "@/components/ui";
import { VisitStatusBadge, WaitTime } from "@/components/visits/visit-status";
import { apiFetch, ApiError } from "@/lib/api";
import { formatTime, isoDate } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { Visit, VisitStatus } from "@/lib/types";

/** Two short tones; browsers only allow audio after the user has clicked once. */
function chime(ctx: AudioContext) {
  [0, 0.25].forEach((delay, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = i ? 1046 : 784;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(0.4, ctx.currentTime + delay + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + 0.22);
    osc.connect(gain).connect(ctx.destination);
    osc.start(ctx.currentTime + delay);
    osc.stop(ctx.currentTime + delay + 0.25);
  });
}

/** Doctor's queue (M-02): polls every 5 s and alerts with sound when a patient arrives. */
export function QueueView() {
  const t = useTranslations();
  const { locale, branch } = useSession();
  const queryClient = useQueryClient();
  const audio = useRef<AudioContext | null>(null);
  const seen = useRef<Set<number> | null>(null);
  const [soundOn, setSoundOn] = useState(false);
  const today = isoDate();

  const { data: visits, isLoading } = useQuery({
    queryKey: ["visits", branch?.id, today, "mine"],
    queryFn: () => apiFetch<Visit[]>(`/visits?date=${today}&mine=1&status=arrived,in_progress,checked_out`),
    refetchInterval: 5_000,
    refetchIntervalInBackground: true,
  });

  useEffect(() => {
    if (!visits) return;
    const arrived = visits.filter((v) => v.status === "arrived");
    if (seen.current) {
      const fresh = arrived.filter((v) => !seen.current!.has(v.id));
      if (fresh.length) {
        if (audio.current) chime(audio.current);
        fresh.forEach((v) => toast.info(t("visits.newArrival", { name: v.patient.full_name }), { duration: 10_000 }));
      }
    }
    seen.current = new Set(visits.map((v) => v.id));
  }, [visits, t]);

  const move = useMutation({
    mutationFn: ({ id, status }: { id: number; status: VisitStatus }) => apiFetch(`/visits/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["visits"] }),
    onError: (e) => toast.error(e instanceof ApiError ? e.message : t("common.error")),
  });

  function enableSound() {
    audio.current ??= new AudioContext();
    audio.current.resume();
    chime(audio.current);
    setSoundOn(true);
  }

  return (
    <>
      <PageHeader
        title={t("visits.queueTitle")}
        actions={
          <Button variant={soundOn ? "secondary" : "accent"} onClick={enableSound} disabled={soundOn}>
            {soundOn ? <Bell className="size-4" /> : <BellOff className="size-4" />}
            {soundOn ? t("visits.soundOn") : t("visits.soundOff")}
          </Button>
        }
      />
      {isLoading ? (
        <Spinner />
      ) : !visits?.length ? (
        <Card>
          <EmptyState icon={<Stethoscope className="size-8" />}>{t("visits.nobodyWaiting")}</EmptyState>
        </Card>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {visits.map((v) => (
            <li key={v.id}>
              <Card className={v.status === "arrived" ? "border-warning p-4" : "p-4"}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Link href={`/patients/${v.patient.id}`} className="text-base font-semibold hover:underline">
                      {v.patient.full_name}
                    </Link>
                    <p className="text-xs text-muted">
                      {v.patient.file_number} · {v.clinic.name} · {t("visits.arrivedAt")} {formatTime(v.arrived_at, locale)}
                    </p>
                  </div>
                  <VisitStatusBadge status={v.status} />
                </div>
                {!!v.patient.allergies?.length && (
                  <p className="mt-3 flex items-center gap-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
                    <TriangleAlert className="size-4 shrink-0" />
                    {t("patients.allergyWarning")}: {v.patient.allergies.join("، ")}
                  </p>
                )}
                <div className="mt-3 flex items-center justify-between text-sm">
                  <span>
                    {t("visits.wait")}: <WaitTime seconds={v.wait_seconds} />
                  </span>
                  {v.status === "arrived" && (
                    <Button size="sm" onClick={() => move.mutate({ id: v.id, status: "in_progress" })}>
                      <DoorOpen className="size-4" />
                      {t("visits.start")}
                    </Button>
                  )}
                  {v.status === "in_progress" && (
                    <Button size="sm" variant="secondary" onClick={() => move.mutate({ id: v.id, status: "checked_out" })}>
                      <LogOut className="size-4 rtl:-scale-x-100" />
                      {t("visits.checkOut")}
                    </Button>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
