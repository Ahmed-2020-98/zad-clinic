"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { apiFetch, ApiError } from "@/lib/api";
import type { MedicalFile, MedicalFileType } from "@/lib/types";
import { Button, Field, Input, Select } from "../ui";

export const FILE_TYPES: MedicalFileType[] = ["panorama", "cbct", "photo_before", "photo_after", "stl", "dicom", "other"];

function guessType(name: string): MedicalFileType {
  const ext = name.split(".").pop()?.toLowerCase();
  if (ext === "stl") return "stl";
  if (ext === "dcm" || ext === "dicom") return "dicom";
  if (ext === "zip") return "cbct";
  return "other";
}

/**
 * Chunked upload (ADR 0004): start → send each 4 MB chunk → complete.
 * Chunks are retried individually so a weak connection does not restart a 500 MB CBCT.
 */
export function FileUploader({ patientId, onDone }: { patientId: number; onDone: () => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [type, setType] = useState<MedicalFileType>("panorama");
  const [progress, setProgress] = useState<number | null>(null);

  async function sendChunk(id: number, index: number, blob: Blob) {
    for (let attempt = 1; ; attempt++) {
      try {
        const body = new FormData();
        body.append("chunk", blob, "chunk");
        return await apiFetch(`/files/${id}/chunks/${index}`, { method: "POST", body });
      } catch (e) {
        if (attempt >= 3 || (e instanceof ApiError && e.status < 500)) throw e;
        await new Promise((r) => setTimeout(r, 1000 * attempt));
      }
    }
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!file) return;
    const f = new FormData(e.currentTarget);
    setProgress(0);
    try {
      const { file: record, chunk_size } = await apiFetch<{ file: MedicalFile; chunk_size: number }>(`/patients/${patientId}/files`, {
        method: "POST",
        body: JSON.stringify({
          type,
          title: f.get("title") || null,
          taken_on: f.get("taken_on") || null,
          original_name: file.name,
          mime_type: file.type || null,
          size: file.size,
        }),
      });
      for (let i = 0; i < record.total_chunks; i++) {
        await sendChunk(record.id, i, file.slice(i * chunk_size, (i + 1) * chunk_size));
        setProgress(Math.round(((i + 1) / record.total_chunks) * 100));
      }
      setProgress(100);
      await apiFetch(`/files/${record.id}/complete`, { method: "POST" });
      toast.success(t("files.done"));
      queryClient.invalidateQueries({ queryKey: ["files", patientId] });
      setFile(null);
      onDone();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("common.error"));
    } finally {
      setProgress(null);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <button
        type="button"
        onClick={() => input.current?.click()}
        className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border p-6 text-sm text-muted hover:border-primary hover:text-primary sm:col-span-2"
      >
        <Upload className="size-6" />
        {file ? (
          <span className="text-foreground" dir="ltr">
            {file.name}
          </span>
        ) : (
          t("files.choose")
        )}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        onChange={(e) => {
          const chosen = e.target.files?.[0] ?? null;
          setFile(chosen);
          if (chosen) {
            if (chosen.type.startsWith("image/")) setType((cur) => (cur === "stl" || cur === "dicom" ? "panorama" : cur));
            else setType(guessType(chosen.name));
          }
        }}
      />
      <Field label={t("files.type")}>
        <Select value={type} onChange={(e) => setType(e.target.value as MedicalFileType)}>
          {FILE_TYPES.map((ft) => (
            <option key={ft} value={ft}>
              {t(`files.types.${ft}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("files.takenOn")}>
        <Input name="taken_on" type="date" dir="ltr" />
      </Field>
      <Field label={t("files.title")} className="sm:col-span-2">
        <Input name="title" placeholder={t("common.optional")} />
      </Field>
      {progress !== null && (
        <div className="sm:col-span-2">
          <div className="h-2 overflow-hidden rounded-full bg-surface-muted">
            <div className="h-full bg-primary transition-all" style={{ width: `${progress}%` }} />
          </div>
          <p className="mt-1 text-xs text-muted">{progress < 100 ? t("files.uploading", { percent: progress }) : t("files.processing")}</p>
        </div>
      )}
      <p className="text-xs text-muted sm:col-span-2">{t("files.permanent")}</p>
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" disabled={!file} loading={progress !== null}>
          {t("files.upload")}
        </Button>
      </div>
    </form>
  );
}
