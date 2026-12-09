"use client";

import clsx from "clsx";
import { Activity, BarChart3, BellRing, BookUser, Boxes, CalendarDays, ClipboardList, Coins, HandCoins, IdCard, Inbox, LifeBuoy, ListChecks, LogOut, Menu, MessageCircle, Moon, Settings, Stethoscope, Sun, Users, Wallet, X } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { SupportList } from "@/lib/types";
import { FINANCE_PERMISSIONS } from "../finance/finance-tabs";
import { SETTINGS_PERMISSIONS } from "../settings/settings-tabs";
import { ReportDialog } from "../support/report-dialog";
import { Select } from "../ui";
import { Logo } from "./logo";

const NAV = [
  { href: "/today", key: "today", icon: ClipboardList, permission: "visits.view" },
  { href: "/queue", key: "queue", icon: Stethoscope, role: "doctor" },
  { href: "/appointments", key: "appointments", icon: CalendarDays, permission: "appointments.view" },
  { href: "/patients", key: "patients", icon: Users, permission: "patients.view" },
  { href: "/cashbox", key: "cashbox", icon: Wallet, any: ["billing.collect", "billing.void"] },
  { href: "/finance", key: "finance", icon: Coins, any: FINANCE_PERMISSIONS },
  { href: "/reports", key: "reports", icon: BarChart3, permission: "reports.view" },
  { href: "/inventory", key: "inventory", icon: Boxes, permission: "inventory.view" },
  { href: "/my-earnings", key: "myEarnings", icon: HandCoins, role: "doctor" },
  { href: "/follow-ups", key: "followUps", icon: BellRing, permission: "followups.view" },
  { href: "/messages", key: "messages", icon: MessageCircle, permission: "messages.view" },
  { href: "/leads", key: "leads", icon: Inbox, permission: "leads.view" },
  { href: "/tasks", key: "tasks", icon: ListChecks, permission: "tasks.view" },
  { href: "/staff", key: "staff", icon: IdCard, permission: "hr.manage" },
  { href: "/directory", key: "directory", icon: BookUser, permission: "directory.view" },
  { href: "/settings", key: "settings", icon: Settings, any: SETTINGS_PERMISSIONS },
  { href: "/system", key: "system", icon: Activity, permission: "system.view" },
  // P9: everyone can report a problem and read the replies.
  { href: "/support", key: "support", icon: LifeBuoy, always: true },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const t = useTranslations();
  const session = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const { user, branch, locale } = session;

  // Leakage alerts are counted in the menu so reception sees them from any screen.
  const followUps = useQuery({
    queryKey: ["follow-ups", "count", branch?.id],
    queryFn: () => apiFetch<{ total: number }>("/follow-ups/count"),
    enabled: !!branch && session.can("followups.view"),
    refetchInterval: 300_000,
  });
  // Managers see how many staff reports are still open.
  const support = useQuery({
    queryKey: ["support", "open"],
    queryFn: () => apiFetch<SupportList>("/support-tickets?status=open"),
    enabled: !!branch && session.can("support.manage"),
    refetchInterval: 300_000,
  });
  const badges: Partial<Record<string, number>> = { followUps: followUps.data?.total, support: support.data?.counts.open };

  const items = NAV.filter((item) =>
    "always" in item ? true : "role" in item ? session.hasRole(item.role) : "any" in item ? item.any.some((p) => session.can(p)) : session.can(item.permission),
  );

  async function logout() {
    await apiFetch("/auth/logout", { method: "POST" }).catch(() => {});
    queryClient.clear();
    session.setUser(null);
    router.replace("/login");
  }

  const sidebar = (
    // Logo and branch on top, the links scroll in the middle, and the account block stays pinned at
    // the bottom: on a laptop screen the owner's menu is taller than the window.
    <nav className="flex h-full min-h-0 flex-col p-4">
      <div className="mb-6 flex shrink-0 items-center justify-between">
        <Logo />
        <button className="rounded-md p-1 lg:hidden" onClick={() => setOpen(false)} aria-label="close menu">
          <X className="size-5" />
        </button>
      </div>

      {user && user.branches.length > 1 && (
        <label className="mb-4 flex shrink-0 flex-col gap-1 text-xs text-muted">
          {t("nav.branch")}
          <Select
            value={branch?.id ?? ""}
            onChange={(e) => {
              session.setBranchId(Number(e.target.value));
              queryClient.invalidateQueries();
            }}
          >
            {user.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {locale === "ar" ? b.name_ar : b.name_en}
              </option>
            ))}
          </Select>
        </label>
      )}

      <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-1">
        {items.map(({ href, key, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              className={clsx(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                active ? "bg-primary text-primary-foreground" : "text-foreground/80 hover:bg-surface-muted",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {t(`nav.${key}`)}
              {!!badges[key] && (
                <span className={clsx("ms-auto min-w-5 rounded-full px-1.5 text-center text-xs font-semibold tabular-nums", active ? "bg-primary-foreground/20" : "bg-danger text-white")}>
                  {badges[key]}
                </span>
              )}
            </Link>
          );
        })}
      </div>

      <div className="mt-4 flex shrink-0 flex-col gap-1 border-t border-border pt-4 text-sm">
        {user && (
          <div className="mb-2 px-3">
            <div className="font-medium">{user.name}</div>
            <div className="text-xs text-muted">{user.roles.map((r) => t(`roles.${r}`)).join("، ")}</div>
          </div>
        )}
        <button
          className="flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-surface-muted"
          onClick={() => {
            setOpen(false);
            setReporting(true);
          }}
        >
          <LifeBuoy className="size-4" aria-hidden />
          {t("nav.report")}
        </button>
        <button className="flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-surface-muted" onClick={() => session.setLocale(locale === "ar" ? "en" : "ar")}>
          <span className="w-4 text-center text-xs font-bold">{locale === "ar" ? "EN" : "ع"}</span>
          {t("nav.language")}
        </button>
        <button className="flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-surface-muted" onClick={session.toggleTheme}>
          {session.theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          {t("nav.theme")}
        </button>
        <button className="flex items-center gap-3 rounded-lg px-3 py-2 text-danger hover:bg-danger-soft" onClick={logout}>
          <LogOut className="size-4 rtl:-scale-x-100" />
          {t("nav.logout")}
        </button>
      </div>
    </nav>
  );

  return (
    <div className="flex min-h-screen">
      <aside className="no-print sticky top-0 hidden h-screen w-64 shrink-0 border-e border-border bg-surface lg:block">{sidebar}</aside>

      {open && (
        <div className="no-print fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 start-0 w-72 bg-surface shadow-xl">{sidebar}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-border bg-surface/90 px-4 py-2 backdrop-blur lg:hidden">
          <button className="rounded-md p-2" onClick={() => setOpen(true)} aria-label="menu">
            <Menu className="size-5" />
          </button>
          <Logo compact />
          <span className="text-xs text-muted">{branch ? (locale === "ar" ? branch.name_ar : branch.name_en) : ""}</span>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 lg:p-8">{children}</main>
      </div>
      <ReportDialog open={reporting} onClose={() => setReporting(false)} />
    </div>
  );
}
