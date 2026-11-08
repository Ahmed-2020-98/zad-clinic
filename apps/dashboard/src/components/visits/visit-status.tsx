"use client";

import { useTranslations } from "next-intl";
import type { VisitStatus } from "@/lib/types";
import { Badge } from "../ui";

const TONE: Record<VisitStatus, "warning" | "primary" | "accent" | "success" | "danger"> = {
  arrived: "warning",
  in_progress: "primary",
  checked_out: "accent",
  completed: "success",
  needs_follow_up: "danger",
};

export function VisitStatusBadge({ status }: { status: VisitStatus }) {
  const t = useTranslations("visits.status");
  return <Badge tone={TONE[status]}>{t(status)}</Badge>;
}

/** Live minutes since arrival (or the frozen wait once the doctor started). */
export function WaitTime({ seconds }: { seconds: number | null }) {
  const t = useTranslations();
  if (seconds == null) return null;
  const minutes = Math.round(seconds / 60);
  return (
    <span className={minutes >= 30 ? "font-semibold text-danger" : minutes >= 15 ? "text-warning" : "text-muted"}>
      {t("common.minutes", { count: minutes })}
    </span>
  );
}
