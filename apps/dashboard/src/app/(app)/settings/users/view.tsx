"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Pencil, ShieldCheck, ShieldOff, UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Badge, Button, Card, Dialog, Field, Input, PageHeader, Select, Spinner, Textarea } from "@/components/ui";
import { apiFetch, ApiError } from "@/lib/api";
import { fieldErrors } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { RolesMatrix, StaffUser } from "@/lib/types";

const GLOBAL_ROLES = ["owner", "admin"];

export function UsersView() {
  const t = useTranslations();
  const { user: me, hasRole, locale } = useSession();
  const [editing, setEditing] = useState<StaffUser | "new" | null>(null);
  const [resetting, setResetting] = useState<StaffUser | null>(null);
  const queryClient = useQueryClient();

  const { data: users, isLoading } = useQuery({ queryKey: ["users"], queryFn: () => apiFetch<StaffUser[]>("/users") });

  const reset2fa = useMutation({
    mutationFn: (id: number) => apiFetch(`/users/${id}/two-factor-reset`, { method: "POST" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      toast.success(t("common.saved"));
    },
  });

  // Mirrors the API rule: only the owner manages owners and admins.
  const canEdit = (u: StaffUser) => hasRole("owner") || !GLOBAL_ROLES.includes(u.role ?? "") || u.id === me?.id;

  return (
    <>
      <PageHeader
        title={t("settings.tabs.users")}
        actions={
          <Button onClick={() => setEditing("new")}>
            <UserPlus className="size-4" />
            {t("settings.users.new")}
          </Button>
        }
      />
      <Card className="overflow-x-auto">
        {isLoading ? (
          <Spinner />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                {["name", "phone", "role", "branches", "twoFactor", "status"].map((k) => (
                  <th key={k} className="px-4 py-3 text-start font-medium">
                    {t(`settings.users.${k}`)}
                  </th>
                ))}
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {users?.map((u) => (
                <tr key={u.id} className={u.is_active ? undefined : "opacity-60"}>
                  <td className="px-4 py-3 font-medium">{u.name}</td>
                  <td className="px-4 py-3" dir="ltr">
                    <span className="block text-end rtl:text-start">{u.phone ?? u.email}</span>
                  </td>
                  <td className="px-4 py-3">{u.role && <Badge tone={GLOBAL_ROLES.includes(u.role) ? "accent" : "primary"}>{t(`roles.${u.role}`)}</Badge>}</td>
                  <td className="px-4 py-3 text-muted">
                    {GLOBAL_ROLES.includes(u.role ?? "") ? t("common.all") : u.branches.map((b) => (locale === "ar" ? b.name_ar : b.name_en)).join("، ") || "—"}
                  </td>
                  <td className="px-4 py-3">
                    {u.two_factor_enabled ? <ShieldCheck className="size-4 text-success" aria-label={t("common.yes")} /> : <span className="text-muted">—</span>}
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={u.is_active ? "success" : "neutral"}>{u.is_active ? t("common.active") : t("common.inactive")}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    {canEdit(u) && (
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" onClick={() => setEditing(u)} aria-label={t("common.edit")} title={t("common.edit")}>
                          <Pencil className="size-4" />
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setResetting(u)} aria-label={t("settings.users.resetPassword")} title={t("settings.users.resetPassword")}>
                          <KeyRound className="size-4" />
                        </Button>
                        {hasRole("owner") && u.two_factor_enabled && (
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={t("settings.users.resetTwoFactor")}
                            title={t("settings.users.resetTwoFactor")}
                            onClick={() => window.confirm(t("settings.users.resetTwoFactorConfirm")) && reset2fa.mutate(u.id)}
                          >
                            <ShieldOff className="size-4" />
                          </Button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Dialog open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? t("settings.users.new") : t("settings.users.edit")} wide>
        {editing && <UserForm user={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
      </Dialog>
      <Dialog open={!!resetting} onClose={() => setResetting(null)} title={`${t("settings.users.resetPassword")} · ${resetting?.name ?? ""}`}>
        {resetting && <PasswordForm user={resetting} onDone={() => setResetting(null)} />}
      </Dialog>
    </>
  );
}

function UserForm({ user, onDone }: { user: StaffUser | null; onDone: () => void }) {
  const t = useTranslations();
  const { user: me, hasRole, locale } = useSession();
  const queryClient = useQueryClient();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [role, setRole] = useState<string>(user?.role ?? "reception");
  const { data: matrix } = useQuery({ queryKey: ["roles"], queryFn: () => apiFetch<RolesMatrix>("/settings/roles") });

  const isSelf = user?.id === me?.id;
  const roleOptions = (matrix?.roles ?? []).filter((r) => hasRole("owner") || !GLOBAL_ROLES.includes(r.name));

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiFetch<StaffUser>(user ? `/users/${user.id}` : "/users", { method: user ? "PATCH" : "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      queryClient.invalidateQueries({ queryKey: ["doctors"] });
      toast.success(t("common.saved"));
      onDone();
    },
    onError: (e) => {
      setErrors(fieldErrors(e));
      if (e instanceof ApiError && !e.fields) toast.error(e.message);
    },
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setErrors({});
    save.mutate({
      name: f.get("name"),
      credentials: role === "doctor" || role === "owner" ? f.get("credentials") || null : (user?.credentials ?? null),
      phone: f.get("phone") || null,
      email: f.get("email") || null,
      ...(user ? {} : { password: f.get("password") }),
      ...(isSelf ? {} : { role, is_active: f.get("is_active") === "on" }),
      branch_ids: f.getAll("branch_ids").map(Number),
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field label={t("settings.users.name")} error={errors.name} className="sm:col-span-2">
        <Input name="name" defaultValue={user?.name} required autoFocus />
      </Field>
      <Field label={t("settings.users.phone")} error={errors.phone} hint={t("settings.users.contactHint")}>
        <Input name="phone" defaultValue={user?.phone ?? ""} inputMode="tel" dir="ltr" />
      </Field>
      <Field label={t("settings.users.email")} error={errors.email}>
        <Input name="email" type="email" defaultValue={user?.email ?? ""} dir="ltr" />
      </Field>
      {!user && (
        <Field label={t("settings.users.password")} error={errors.password} hint={t("settings.users.passwordHint")}>
          <Input name="password" type="password" minLength={8} required autoComplete="new-password" dir="ltr" />
        </Field>
      )}
      <Field label={t("settings.users.role")} error={errors.role}>
        <Select value={role} onChange={(e) => setRole(e.target.value)} disabled={isSelf}>
          {roleOptions.map((r) => (
            <option key={r.name} value={r.name}>
              {t(`roles.${r.name}`)}
            </option>
          ))}
        </Select>
      </Field>
      {(role === "doctor" || role === "owner") && (
        <Field label={t("settings.users.credentials")} error={errors.credentials} hint={t("settings.users.credentialsHint")} className="sm:col-span-2">
          <Textarea name="credentials" defaultValue={user?.credentials ?? ""} rows={3} />
        </Field>
      )}
      <fieldset className="sm:col-span-2">
        <legend className="mb-1.5 text-sm font-medium">{t("settings.users.branches")}</legend>
        {GLOBAL_ROLES.includes(role) ? (
          <p className="text-sm text-muted">{t("settings.users.branchesHint")}</p>
        ) : (
          <div className="flex flex-wrap gap-4">
            {me?.branches.map((b) => (
              <label key={b.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="branch_ids" value={b.id} defaultChecked={user?.branches.some((x) => x.id === b.id)} className="size-4 accent-[var(--primary)]" />
                {locale === "ar" ? b.name_ar : b.name_en}
              </label>
            ))}
          </div>
        )}
        {errors.branch_ids && <p className="mt-1 text-xs text-danger">{errors.branch_ids}</p>}
      </fieldset>
      {user && !isSelf && (
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" name="is_active" defaultChecked={user.is_active} className="size-4 accent-[var(--primary)]" />
          {t("common.active")}
        </label>
      )}
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" loading={save.isPending}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}

function PasswordForm({ user, onDone }: { user: StaffUser; onDone: () => void }) {
  const t = useTranslations();
  const [error, setError] = useState<string>();
  const save = useMutation({
    mutationFn: (password: string) => apiFetch(`/users/${user.id}/password`, { method: "POST", body: JSON.stringify({ password }) }),
    onSuccess: () => {
      toast.success(t("settings.users.passwordDone"));
      onDone();
    },
    onError: (e) => setError(fieldErrors(e).password ?? (e as Error).message),
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(String(new FormData(e.currentTarget).get("password")));
      }}
      className="flex flex-col gap-4"
    >
      <Field label={t("settings.users.password")} hint={t("settings.users.passwordHint")} error={error}>
        <Input name="password" type="password" minLength={8} required autoFocus autoComplete="new-password" dir="ltr" />
      </Field>
      <div className="flex justify-end">
        <Button type="submit" loading={save.isPending}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}
