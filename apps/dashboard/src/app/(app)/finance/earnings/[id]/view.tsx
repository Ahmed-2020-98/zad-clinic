"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { EarningsDetail } from "@/components/finance/earnings-detail";
import { isoMonth } from "@/lib/format";
import { useSession } from "@/lib/session";

export function DoctorEarningsView() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const router = useRouter();
  const { can } = useSession();
  const month = params.get("month") ?? isoMonth();
  return <EarningsDetail doctorId={Number(id)} month={month} onMonth={(m) => router.replace(`/finance/earnings/${id}?month=${m}`)} manage={can("earnings.manage")} />;
}
