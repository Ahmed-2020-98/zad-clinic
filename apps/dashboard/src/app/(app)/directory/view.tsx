"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookUser, Pencil, Phone, Plus, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useDeferredValue, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Badge, Button, Card, cx, Dialog, EmptyState, Field, Input, PageHeader, Select, Spinner, Tabs, Textarea } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { fieldErrors } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { Contact, ContactKind } from "@/lib/types";

const KINDS: ContactKind[] = ["supplier", "technician", "maintenance", "lab", "other"];

/** M-15: suppliers, technicians and maintenance — one shared phone book for both branches. */
export function DirectoryView() {
  const t = useTranslations("directory");
  const { can } = useSession();
  const [kind, setKind] = useState<ContactKind | "all">("all");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Contact | "new" | null>(null);
  const search = useDeferredValue(q.trim());
  const params = new URLSearchParams({ ...(kind !== "all" ? { kind } : {}), ...(search.length >= 2 ? { q: search } : {}) });
  const { data, isLoading } = useQuery({ queryKey: ["contacts", params.toString()], queryFn: () => apiFetch<Contact[]>(`/contacts?${params}`), placeholderData: (p) => p });

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          can("directory.manage") && (
            <Button onClick={() => setEditing("new")}>
              <Plus className="size-4" />
              {t("new")}
            </Button>
          )
        }
      >
        <p className="text-sm text-muted">{t("intro")}</p>
      </PageHeader>

      <Tabs<ContactKind | "all"> value={kind} onChange={setKind} tabs={[{ id: "all", label: t("all") }, ...KINDS.map((k) => ({ id: k, label: t(`kinds.${k}`) }))]} />
      <label className="relative mb-4 block max-w-md">
        <span className="sr-only">{t("search")}</span>
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} className="ps-9" />
      </label>

      {isLoading || !data ? (
        <Spinner />
      ) : data.length === 0 ? (
        <Card>
          <EmptyState icon={<BookUser className="size-8" />}>{t("empty")}</EmptyState>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {data.map((c) => (
            <Card key={c.id} className={cx("flex flex-col gap-2 p-4", !c.is_active && "opacity-60")}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-semibold">{c.name}</div>
                  {c.company && <div className="truncate text-sm text-muted">{c.company}</div>}
                </div>
                <Badge tone={c.kind === "supplier" ? "primary" : c.kind === "technician" ? "accent" : "neutral"}>{t(`kinds.${c.kind}`)}</Badge>
              </div>
              {c.specialty && <p className="text-sm">{c.specialty}</p>}
              {c.notes && <p className="text-xs text-muted">{c.notes}</p>}
              <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
                {[c.phone, c.phone_alt].filter(Boolean).map((p) => (
                  <a key={p} href={`tel:${p}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-sm hover:bg-surface-muted" dir="ltr" aria-label={`${t("call")} ${p}`}>
                    <Phone className="size-3.5" aria-hidden />
                    {p}
                  </a>
                ))}
                {can("directory.manage") && (
                  <button type="button" onClick={() => setEditing(c)} className="ms-auto grid size-8 place-items-center rounded-lg hover:bg-surface-muted" aria-label={`${t("edit")}: ${c.name}`}>
                    <Pencil className="size-3.5" />
                  </button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? t("new") : editing?.name}>
        {editing && <ContactForm contact={editing === "new" ? null : editing} defaultKind={kind === "all" ? "supplier" : kind} onDone={() => setEditing(null)} />}
      </Dialog>
    </>
  );
}

function ContactForm({ contact, defaultKind, onDone }: { contact: Contact | null; defaultKind: ContactKind; onDone: () => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: (body: object) => apiFetch(contact ? `/contacts/${contact.id}` : "/contacts", { method: contact ? "PATCH" : "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["contacts"] });
      toast.success(t("common.saved"));
      onDone();
    },
    onError: (e) => setErrors(fieldErrors(e)),
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const v = (k: string) => (f.get(k) as string)?.trim() || null;
    save.mutate({
      kind: f.get("kind"),
      name: v("name"),
      company: v("company"),
      phone: v("phone"),
      phone_alt: v("phone_alt"),
      email: v("email"),
      specialty: v("specialty"),
      notes: v("notes"),
      ...(contact ? { is_active: f.get("is_active") === "on" } : {}),
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field label={t("directory.kind")}>
        <Select name="kind" defaultValue={contact?.kind ?? defaultKind}>
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`directory.kinds.${k}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("directory.name")} error={errors.name}>
        <Input name="name" required defaultValue={contact?.name} autoFocus />
      </Field>
      <Field label={t("directory.company")}>
        <Input name="company" defaultValue={contact?.company ?? ""} />
      </Field>
      <Field label={t("directory.specialty")}>
        <Input name="specialty" defaultValue={contact?.specialty ?? ""} />
      </Field>
      <Field label={t("directory.phone")} error={errors.phone}>
        <Input name="phone" required inputMode="tel" defaultValue={contact?.phone} dir="ltr" />
      </Field>
      <Field label={t("directory.phoneAlt")} error={errors.phone_alt} hint={t("common.optional")}>
        <Input name="phone_alt" inputMode="tel" defaultValue={contact?.phone_alt ?? ""} dir="ltr" />
      </Field>
      <Field label={t("directory.email")} error={errors.email} hint={t("common.optional")} className="sm:col-span-2">
        <Input name="email" type="email" defaultValue={contact?.email ?? ""} dir="ltr" />
      </Field>
      <Field label={t("directory.notes")} className="sm:col-span-2">
        <Textarea name="notes" rows={2} defaultValue={contact?.notes ?? ""} />
      </Field>
      {contact && (
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" name="is_active" defaultChecked={contact.is_active} className="size-4 accent-[var(--primary)]" />
          {t("common.active")}
        </label>
      )}
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" loading={save.isPending}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}
