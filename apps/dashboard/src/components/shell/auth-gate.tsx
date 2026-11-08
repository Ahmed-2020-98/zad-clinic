"use client";

import type { ReactNode } from "react";
import { useRequireAuth } from "@/lib/session";
import { Spinner } from "../ui";
import { AppShell } from "./app-shell";

export function AuthGate({ children }: { children: ReactNode }) {
  const { user, loading, branch } = useRequireAuth();
  if (loading || !user || user.two_factor_setup_required || !branch) return <Spinner />;
  return <AppShell>{children}</AppShell>;
}
