"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { formatDate } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { MedicalFile } from "@/lib/types";
import { Field, Select, Tabs } from "../ui";

type Mode = "side" | "slider";

const contentUrl = (id: number) => `/api/files/${id}/content`;
const when = (f: MedicalFile) => f.taken_on ?? f.created_at ?? "";
const newest = (files: MedicalFile[]) => [...files].sort((a, b) => when(b).localeCompare(when(a)))[0];

/**
 * M-03: a before photo next to an after photo, or one over the other with a slider. Defaults to
 * the latest "before" and "after" photos; any two images of the patient can be picked.
 */
export function CompareImages({ images }: { images: MedicalFile[] }) {
  const t = useTranslations("files");
  const { locale } = useSession();
  const oldestFirst = [...images].sort((a, b) => when(a).localeCompare(when(b)));
  const before0 = newest(images.filter((f) => f.type === "photo_before")) ?? oldestFirst[0];
  const after0 = newest(images.filter((f) => f.type === "photo_after" && f.id !== before0.id)) ?? oldestFirst.findLast((f) => f.id !== before0.id) ?? before0;

  const [beforeId, setBeforeId] = useState(before0.id);
  const [afterId, setAfterId] = useState(after0.id);
  const [mode, setMode] = useState<Mode>("slider");
  const [split, setSplit] = useState(50);
  const before = images.find((f) => f.id === beforeId) ?? before0;
  const after = images.find((f) => f.id === afterId) ?? after0;
  const name = (f: MedicalFile) => `${f.title || f.original_name} · ${formatDate(when(f), locale)}`;
  const rtl = locale === "ar";

  const picker = (label: string, value: number, onChange: (id: number) => void) => (
    <Field label={label}>
      <Select value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {oldestFirst.map((f) => (
          <option key={f.id} value={f.id}>
            {t(`types.${f.type}`)} — {name(f)}
          </option>
        ))}
      </Select>
    </Field>
  );

  const caption = (f: MedicalFile, label: string) => (
    <span className="rounded bg-black/60 px-2 py-0.5 text-xs font-medium text-white">
      {label} · {formatDate(when(f), locale)}
    </span>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {picker(t("before"), beforeId, setBeforeId)}
        {picker(t("after"), afterId, setAfterId)}
      </div>
      <Tabs<Mode> value={mode} onChange={setMode} tabs={[{ id: "slider", label: t("slider") }, { id: "side", label: t("sideBySide") }]} />

      {mode === "side" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              [before, t("before")],
              [after, t("after")],
            ] as const
          ).map(([f, label]) => (
            <figure key={label} className="relative overflow-hidden rounded-lg bg-surface-muted">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={contentUrl(f.id)} alt={name(f)} className="max-h-[60vh] w-full object-contain" />
              <figcaption className="absolute start-2 top-2">{caption(f, label)}</figcaption>
            </figure>
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="relative overflow-hidden rounded-lg bg-surface-muted select-none">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={contentUrl(after.id)} alt={name(after)} className="max-h-[60vh] w-full object-contain" draggable={false} />
            {/* The before photo covers the start side up to the slider. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={contentUrl(before.id)}
              alt={name(before)}
              draggable={false}
              className="absolute inset-0 h-full w-full object-contain"
              style={{ clipPath: rtl ? `inset(0 0 0 ${100 - split}%)` : `inset(0 ${100 - split}% 0 0)` }}
            />
            <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.3)]" style={{ insetInlineStart: `${split}%` }} aria-hidden />
            <span className="absolute start-2 top-2">{caption(before, t("before"))}</span>
            <span className="absolute end-2 top-2">{caption(after, t("after"))}</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={split}
            onChange={(e) => setSplit(Number(e.target.value))}
            className="w-full accent-[var(--primary)]"
            aria-label={t("slider")}
          />
        </div>
      )}
    </div>
  );
}
