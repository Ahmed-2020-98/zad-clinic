import type { ReactNode } from "react";
import { FinanceTabs } from "@/components/finance/finance-tabs";

export const instant = false;

export default function FinanceLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <FinanceTabs />
      {children}
    </>
  );
}
