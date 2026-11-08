"use client";

import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "./api";
import { useSession } from "./session";
import type { Person } from "./types";

/** Doctors working in the current branch. */
export function useDoctors() {
  const { branch } = useSession();
  return useQuery({ queryKey: ["doctors", branch?.id], queryFn: () => apiFetch<Person[]>("/doctors"), staleTime: 5 * 60_000 });
}

export function useClinics() {
  return useSession().branch?.clinics ?? [];
}

/** Turns a Laravel validation error into a field → message map. */
export function fieldErrors(error: unknown): Record<string, string> {
  const fields = (error as { fields?: Record<string, string[]> })?.fields ?? {};
  return Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v[0]]));
}
