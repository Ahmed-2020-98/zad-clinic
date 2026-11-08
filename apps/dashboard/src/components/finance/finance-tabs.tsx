"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useSession } from "@/lib/session";
import { Input } from "../ui";

export const FINANCE_TABS = [
  { id: "installments", any: ["installments.manage"] },
  { id: "labs", any: ["labs.view"] },
  { id: "expenses", any: ["expenses.manage"] },
  { id: "earnings", any: ["earnings.view"] },
] as const;

export const FINANCE_PERMISSIONS = [...new Set(FINANCE_TABS.flatMap((t) => t.any))];

export function useFinanceTabs() {
  const { can } = useSession();
  return FINANCE_TABS.filter((tab) => tab.any.some((p) => can(p)));
}

export function FinanceTabs() {
  const t = useTranslations("finance.tabs");
  const pathname = usePathname();
  const tabs = useFinanceTabs();
  return (
    <nav className="no-print mb-6 flex gap-1 overflow-x-auto border-b border-border" aria-label={t("installments")}>
      {tabs.map((tab) => {
        const href = `/finance/${tab.id}`;
        const active = pathname.startsWith(href);
        return (
          <Link
            key={tab.id}
            href={href}
            aria-current={active ? "page" : undefined}
            className={clsx(
              "-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
              active ? "border-primary text-primary" : "border-transparent text-muted hover:text-foreground",
            )}
          >
            {t(tab.id)}
          </Link>
        );
      })}
    </nav>
  );
}

export function MonthPicker({ value, onChange }: { value: string; onChange: (month: string) => void }) {
  const t = useTranslations("finance");
  return <Input type="month" aria-label={t("month")} value={value} onChange={(e) => e.target.value && onChange(e.target.value)} className="w-44" dir="ltr" />;
}
