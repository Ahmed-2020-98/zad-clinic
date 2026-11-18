"use client";

import { useQuery } from "@tanstack/react-query";
import { Box, Columns2, Download, FileImage, FileQuestion, Plus, ScanLine } from "lucide-react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { formatBytes, formatDate } from "@/lib/format";
import { useSession } from "@/lib/session";
import type { MedicalFile } from "@/lib/types";
import { Badge, Button, Dialog, EmptyState, Spinner } from "../ui";
import { CompareImages } from "./compare-images";
import { FileUploader } from "./file-uploader";

const StlViewer = dynamic(() => import("./stl-viewer").then((m) => m.StlViewer), { ssr: false, loading: () => <Spinner /> });
const DicomViewer = dynamic(() => import("./dicom-viewer").then((m) => m.DicomViewer), { ssr: false, loading: () => <Spinner /> });

const contentUrl = (id: number, download = false) => `/api/files/${id}/content${download ? "?download=1" : ""}`;
const isImage = (f: MedicalFile) => (f.mime_type ?? "").startsWith("image/");
/** CBCT exports come as one .dcm or a .zip of the series; both open in the DICOM viewer. */
const isDicom = (f: MedicalFile) =>
  !isImage(f) && (f.type === "dicom" || f.type === "cbct" || f.mime_type === "application/dicom" || /\.(dcm|dicom)$/i.test(f.original_name));

export function PatientFiles({ patientId }: { patientId: number }) {
  const t = useTranslations();
  const { can, locale } = useSession();
  const [uploading, setUploading] = useState(false);
  const [viewing, setViewing] = useState<MedicalFile | null>(null);
  const [comparing, setComparing] = useState(false);
  const { data: files, isLoading } = useQuery({
    queryKey: ["files", patientId],
    queryFn: () => apiFetch<MedicalFile[]>(`/patients/${patientId}/files`),
  });
  const images = (files ?? []).filter(isImage);

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-xs text-muted">{t("files.permanent")}</p>
        <div className="flex flex-wrap gap-2">
          {images.length >= 2 && (
            <Button size="sm" variant="secondary" onClick={() => setComparing(true)}>
              <Columns2 className="size-4" />
              {t("files.compare")}
            </Button>
          )}
          {can("files.upload") && (
            <Button size="sm" onClick={() => setUploading(true)}>
              <Plus className="size-4" />
              {t("files.upload")}
            </Button>
          )}
        </div>
      </div>

      {isLoading ? (
        <Spinner />
      ) : !files?.length ? (
        <EmptyState icon={<FileImage className="size-8" />}>{t("common.empty")}</EmptyState>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {files.map((f) => (
            <li key={f.id}>
              <button
                type="button"
                onClick={() => setViewing(f)}
                className="flex w-full flex-col overflow-hidden rounded-xl border border-border text-start transition-shadow hover:shadow-md"
              >
                <div className="grid h-36 place-items-center bg-surface-muted">
                  {isImage(f) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={contentUrl(f.id)} alt={f.title ?? f.original_name} className="h-full w-full object-cover" loading="lazy" />
                  ) : f.type === "stl" ? (
                    <Box className="size-10 text-primary" />
                  ) : isDicom(f) ? (
                    <ScanLine className="size-10 text-primary" />
                  ) : (
                    <FileQuestion className="size-10 text-muted" />
                  )}
                </div>
                <div className="flex flex-col gap-1 p-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{f.title || f.original_name}</span>
                    <Badge tone="primary">{t(`files.types.${f.type}`)}</Badge>
                  </div>
                  <span className="text-xs text-muted">
                    {formatDate(f.taken_on ?? f.created_at, locale)} · {formatBytes(f.size)}
                  </span>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={uploading} onClose={() => setUploading(false)} title={t("files.upload")}>
        <FileUploader patientId={patientId} onDone={() => setUploading(false)} />
      </Dialog>

      <Dialog open={comparing} onClose={() => setComparing(false)} title={t("files.compare")} wide>
        {comparing && <CompareImages images={images} />}
      </Dialog>

      <Dialog open={!!viewing} onClose={() => setViewing(null)} title={viewing?.title || viewing?.original_name} wide>
        {viewing && (
          <div className="flex flex-col gap-4">
            {viewing.type === "stl" ? (
              <StlViewer url={contentUrl(viewing.id)} />
            ) : isDicom(viewing) ? (
              <DicomViewer url={contentUrl(viewing.id)} />
            ) : isImage(viewing) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={contentUrl(viewing.id)} alt={viewing.original_name} className="max-h-[65vh] w-full rounded-lg object-contain" />
            ) : (
              <EmptyState icon={<FileQuestion className="size-8" />}>{t("files.noPreview")}</EmptyState>
            )}
            <div className="flex justify-end">
              <a href={contentUrl(viewing.id, true)} className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm hover:bg-surface-muted">
                <Download className="size-4" />
                {t("files.download")}
              </a>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
