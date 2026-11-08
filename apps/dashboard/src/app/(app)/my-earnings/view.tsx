"use client";

import { useState } from "react";
import { EarningsDetail } from "@/components/finance/earnings-detail";
import { isoMonth } from "@/lib/format";
import { useSession } from "@/lib/session";

/** The signed-in doctor's own earnings (earnings.own). */
export function MyEarningsView() {
  const { user } = useSession();
  const [month, setMonth] = useState(isoMonth());
  if (!user) return null;
  return <EarningsDetail doctorId={user.id} month={month} onMonth={setMonth} manage={false} />;
}
