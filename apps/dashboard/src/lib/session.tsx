"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import { apiFetch, ApiError, setApiBranch } from "./api";
import { usePref, writePref } from "./prefs";
import type { Branch, Me } from "./types";

type Locale = "ar" | "en";
type Theme = "light" | "dark";

type Session = {
  user: Me | null;
  loading: boolean;
  branch: Branch | null;
  setBranchId: (id: number) => void;
  locale: Locale;
  setLocale: (locale: Locale) => void;
  theme: Theme;
  toggleTheme: () => void;
  can: (permission: string) => boolean;
  hasRole: (role: string) => boolean;
  setUser: (user: Me | null) => void;
};

const SessionContext = createContext<Session | null>(null);
const messages = { ar, en };

async function fetchMe(): Promise<Me | null> {
  try {
    return (await apiFetch<{ user: Me }>("/me")).user;
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return null;
    throw e;
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [locale, setLocalePref] = usePref<Locale>("zad.locale", "ar");
  const [theme, setTheme] = usePref<Theme>("zad.theme", "light");
  const [branchPref, setBranchPref] = usePref<string>("zad.branch", "");
  const me = useQuery({ queryKey: ["me"], queryFn: fetchMe, staleTime: Infinity, retry: 1 });
  const user = me.data ?? null;

  const branch = user?.branches.find((b) => String(b.id) === branchPref) ?? user?.branches[0] ?? null;
  // The API client reads the branch header synchronously, before any child query runs.
  setApiBranch(branch?.id ?? null);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  }, [locale]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const value = useMemo<Session>(() => {
    const permissions = new Set(user?.permissions ?? []);
    return {
      user,
      loading: me.isPending,
      branch,
      setBranchId: (id) => setBranchPref(String(id)),
      locale,
      setLocale: (next) => {
        setLocalePref(next);
        if (user) apiFetch("/me", { method: "PATCH", body: JSON.stringify({ locale: next }) }).catch(() => {});
      },
      theme,
      toggleTheme: () => setTheme(theme === "dark" ? "light" : "dark"),
      can: (p) => permissions.has(p),
      hasRole: (r) => user?.roles.includes(r) ?? false,
      setUser: (next) => {
        if (next) writePref("zad.locale", next.locale);
        queryClient.setQueryData(["me"], next);
      },
    };
  }, [user, me.isPending, branch, locale, theme, setBranchPref, setLocalePref, setTheme, queryClient]);

  return (
    <SessionContext.Provider value={value}>
      <NextIntlClientProvider locale={locale} messages={messages[locale]} timeZone="Africa/Cairo">
        {children}
      </NextIntlClientProvider>
    </SessionContext.Provider>
  );
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside SessionProvider");
  return ctx;
}

/** Sends signed-out users to /login and owners/admins without 2FA to the setup page. */
export function useRequireAuth() {
  const session = useSession();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (session.loading) return;
    if (!session.user) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    else if (session.user.two_factor_setup_required) router.replace("/setup-2fa");
  }, [session.loading, session.user, router, pathname]);

  return session;
}
