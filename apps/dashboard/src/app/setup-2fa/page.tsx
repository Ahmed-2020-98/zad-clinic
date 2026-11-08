"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Logo } from "@/components/shell/logo";
import { Button, Card, Field, Input, Spinner } from "@/components/ui";
import { apiFetch, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { Me } from "@/lib/types";

export default function SetupTwoFactorPage() {
  const t = useTranslations();
  const router = useRouter();
  const session = useSession();
  const [setup, setSetup] = useState<{ secret: string; qr_svg: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (session.loading) return;
    if (!session.user) return router.replace("/login");
    if (!session.user.two_factor_setup_required) return router.replace("/today");
    apiFetch<{ secret: string; qr_svg: string }>("/auth/two-factor/setup", { method: "POST" })
      .then(setSetup)
      .catch(() => setError(t("common.error")));
  }, [session.loading, session.user, router, t]);

  async function confirm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { user } = await apiFetch<{ user: Me }>("/auth/two-factor/confirm", {
        method: "POST",
        body: JSON.stringify({ code: new FormData(e.currentTarget).get("code") }),
      });
      session.setUser(user);
      router.replace("/today");
    } catch (err) {
      setError(err instanceof ApiError ? err.fields?.code?.[0] ?? err.message : t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center p-4">
      <Card className="w-full max-w-md p-6">
        <div className="mb-4 flex flex-col items-center gap-3 text-center">
          <Logo />
          <h1 className="text-lg font-semibold">{t("auth.setupTitle")}</h1>
          <p className="text-sm text-muted">{t("auth.setupHint")}</p>
        </div>
        {!setup ? (
          error ? <p className="text-center text-sm text-danger">{error}</p> : <Spinner />
        ) : (
          <form onSubmit={confirm} className="flex flex-col items-center gap-4">
            <div className="rounded-xl bg-white p-3" dangerouslySetInnerHTML={{ __html: setup.qr_svg }} />
            <p className="text-center text-xs text-muted">
              {t("auth.manualKey")}
              <code className="mt-1 block select-all font-mono text-sm text-foreground" dir="ltr">
                {setup.secret}
              </code>
            </p>
            <Field label={t("auth.code")} className="w-full">
              <Input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required dir="ltr" className="text-center text-lg tracking-[0.5em]" />
            </Field>
            {error && <p className="text-sm text-danger">{error}</p>}
            <Button type="submit" loading={busy} className="w-full">
              {t("auth.verify")}
            </Button>
          </form>
        )}
      </Card>
    </main>
  );
}
