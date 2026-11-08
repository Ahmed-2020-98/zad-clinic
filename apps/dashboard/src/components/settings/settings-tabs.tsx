"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useSession } from "@/lib/session";

export const SETTINGS_TABS = [
  { id: "users", any: ["users.manage"] },
  { id: "schedules", any: ["users.manage"] },
  { id: "branches", any: ["settings.manage"] },
  { id: "roles", any: ["users.manage", "settings.manage"] },
  { id: "procedures", any: ["procedures.manage"] },
  { id: "catalog", any: ["catalog.manage"] },
  { id: "messages", any: ["messages.templates"] },
  { id: "activity", any: ["activity.view"] },
] as const;

export const SETTINGS_PERMISSIONS = [...new Set(SETTINGS_TABS.flatMap((t) => t.any))];

export function useSettingsTabs() {
  const { can } = useSession();
  return SETTINGS_TABS.filter((tab) => tab.any.some((p) => can(p)));
}

export function SettingsTabs() {
  const t = useTranslations("settings.tabs");
  const pathname = usePathname();
  const tabs = useSettingsTabs();

  return (
    <nav className="no-print mb-6 flex gap-1 overflow-x-auto border-b border-border" aria-label={t("users")}>
      {tabs.map((tab) => {
        const href = `/settings/${tab.id}`;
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
