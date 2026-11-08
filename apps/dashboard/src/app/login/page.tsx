"use client";

import { useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { Logo } from "@/components/shell/logo";
import { Button, Card, Field, Input } from "@/components/ui";
import { apiFetch, ApiError, ensureCsrfCookie } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { Me } from "@/lib/types";

function LoginForm() {
  const t = useTranslations();
  const router = useRouter();
  const params = useSearchParams();
  const session = useSession();
  const [step, setStep] = useState<"password" | "code">("password");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function done(user: Me) {
    session.setUser(user);
    const next = params.get("next");
    router.replace(user.two_factor_setup_required ? "/setup-2fa" : next && next.startsWith("/") ? next : "/today");
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await ensureCsrfCookie();
      if (step === "password") {
        const res = await apiFetch<{ two_factor: boolean; user?: Me }>("/auth/login", {
          method: "POST",
          body: JSON.stringify({ login: form.get("login"), password: form.get("password"), remember: form.get("remember") === "on" }),
        });
        if (res.two_factor) setStep("code");
        else if (res.user) done(res.user);
      } else {
        const res = await apiFetch<{ user: Me }>("/auth/two-factor-challenge", { method: "POST", body: JSON.stringify({ code: form.get("code") }) });
        done(res.user);
      }
    } catch (err) {
      setError(err instanceof ApiError ? Object.values(err.fields ?? {})[0]?.[0] ?? err.message : t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="w-full max-w-sm p-6 shadow-sm">
      <div className="mb-6 flex flex-col items-center gap-3 text-center">
        <Logo />
        <h1 className="text-lg font-semibold">{step === "password" ? t("auth.title") : t("auth.codeTitle")}</h1>
        {step === "code" && <p className="text-sm text-muted">{t("auth.codeHint")}</p>}
      </div>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {step === "password" ? (
          <>
            <Field label={t("auth.login")}>
              <Input name="login" autoComplete="username" inputMode="email" required autoFocus dir="ltr" />
            </Field>
            <Field label={t("auth.password")}>
              <Input name="password" type="password" autoComplete="current-password" required dir="ltr" />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="remember" className="size-4 accent-[var(--primary)]" />
              {t("auth.remember")}
            </label>
          </>
        ) : (
          <Field label={t("auth.code")}>
            <Input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus dir="ltr" className="text-center text-lg tracking-[0.5em]" />
          </Field>
        )}
        {error && (
          <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}
        <Button type="submit" loading={busy}>
          {step === "password" ? t("auth.submit") : t("auth.verify")}
        </Button>
      </form>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-[radial-gradient(ellipse_at_top,var(--zad-petrol-50),transparent_60%)] p-4 dark:bg-none">
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
