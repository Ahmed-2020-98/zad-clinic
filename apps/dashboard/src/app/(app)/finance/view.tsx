"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useFinanceTabs } from "@/components/finance/finance-tabs";
import { EmptyState, Spinner } from "@/components/ui";

export function FinanceIndexView() {
  const router = useRouter();
  const first = useFinanceTabs()[0]?.id;
  useEffect(() => {
    if (first) router.replace(`/finance/${first}`);
  }, [first, router]);
  return first ? <Spinner /> : <EmptyState>—</EmptyState>;
}
