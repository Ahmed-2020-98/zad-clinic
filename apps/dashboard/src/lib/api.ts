"use client";

import type { Schemas } from "@zad/api-client";

export type { Schemas };

let currentBranchId: number | null = null;

export function setApiBranch(id: number | null) {
  currentBranchId = id;
}

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.split("; ").find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.split("=")[1]) : null;
}

/** Headers every API call needs: Sanctum's XSRF token and the working branch. */
export function apiHeaders(): Record<string, string> {
  const headers: Record<string, string> = { "X-Requested-With": "XMLHttpRequest" };
  const xsrf = readCookie("XSRF-TOKEN");
  if (xsrf) headers["X-XSRF-TOKEN"] = xsrf;
  if (currentBranchId) headers["X-Branch-Id"] = String(currentBranchId);
  return headers;
}

export async function ensureCsrfCookie() {
  if (!readCookie("XSRF-TOKEN")) await fetch("/sanctum/csrf-cookie", { credentials: "include" });
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    public fields?: Record<string, string[]>,
    public body?: unknown,
  ) {
    super(message);
  }
}

/** Calls the Laravel API through the dashboard rewrite with session cookie, XSRF token and branch header. */
export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  await ensureCsrfCookie();
  const response = await fetch(`/api${path}`, {
    ...init,
    credentials: "include",
    headers: { Accept: "application/json", ...(init.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}), ...apiHeaders(), ...init.headers },
  });
  const body = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(body?.message ?? response.statusText, response.status, body?.code, body?.errors, body);
  return body as T;
}
