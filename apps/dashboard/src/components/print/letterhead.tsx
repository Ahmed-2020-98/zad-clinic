"use client";

import { MapPin, Phone, Printer } from "lucide-react";
import { useTranslations } from "next-intl";
import QRCode from "qrcode";
import { useEffect, useState, type ReactNode } from "react";
import { useSession } from "@/lib/session";
import type { Branch, LetterheadDoctor } from "@/lib/types";
import { Button } from "../ui";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://zaddentalcenter.com";
// Brand gold for the rules and petrol for the labels (docs/brand.md). Inline so they print
// without the browser's "background graphics" option.
const GOLD = "#ffc251";
const LABEL = "#005362";

type LetterheadBranch = Pick<Branch, "name_ar" | "name_en"> & Partial<Pick<Branch, "address" | "phone" | "whatsapp">>;

/** "0503504030" → "050 3 50 40 30" style groups, as printed on the paper. */
function spaced(phone: string) {
  const d = phone.replace(/\D/g, "");
  return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 4)} ${d.slice(4, 6)} ${d.slice(6, 8)} ${d.slice(8)}` : d.length === 11 ? `${d.slice(0, 3)} ${d.slice(3, 5)} ${d.slice(5, 7)} ${d.slice(7, 9)} ${d.slice(9)}` : phone;
}

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 12 12 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7a2.8 2.8 0 0 0 1.8-1.3 2.3 2.3 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3Z" />
    </svg>
  );
}

function SiteQr() {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    QRCode.toString(SITE_URL, { type: "svg", margin: 0, errorCorrectionLevel: "M" }).then(setSvg, () => setSvg(null));
  }, []);
  return (
    <div className="flex flex-col items-center gap-0.5">
      <span className="text-[8px] font-bold">Scan me</span>
      <div className="size-[15mm] rounded border border-black p-0.5" dangerouslySetInnerHTML={svg ? { __html: svg } : undefined} />
    </div>
  );
}

/**
 * The center's printed paper (A5 like the prescription pad, or A4): the mark and name on one side, the
 * treating doctor and his titles on the other, a name / age / date line, the faint mark behind the
 * content, and the booking line, phones, address and a QR to the site at the bottom. Prints itself
 * once `ready`.
 */
export function Letterhead({
  ready,
  size = "A5",
  doctor,
  branch,
  branchId,
  branchName,
  patient,
  date,
  children,
}: {
  ready: boolean;
  size?: "A5" | "A4";
  doctor?: LetterheadDoctor | null;
  branch?: LetterheadBranch | null;
  /** A branch of the signed-in user, looked up with its contact details (receipts carry only the id). */
  branchId?: number;
  /** Shown in the doctor's place when there is no doctor (receipts, statements, reports). */
  branchName?: string;
  patient?: { name: string; age?: number | null };
  date?: string;
  children: ReactNode;
}) {
  const t = useTranslations();
  const session = useSession();
  const b = branch ?? session.user?.branches.find((x) => x.id === branchId) ?? session.branch;
  const name = (x: LetterheadBranch) => (session.locale === "ar" ? x.name_ar : x.name_en);

  useEffect(() => {
    // `?preview` shows the page without opening the print dialog (checking a layout, sharing a link).
    if (!ready || new URLSearchParams(window.location.search).has("preview")) return;
    const id = setTimeout(() => window.print(), 400);
    return () => clearTimeout(id);
  }, [ready]);

  const a5 = size === "A5";
  return (
    <main className="min-h-screen bg-surface-muted py-6 print:bg-white print:py-0">
      <style>{`@page { size: ${size}; margin: 0; } @media print { .sheet { box-shadow: none; } } .sheet { -webkit-print-color-adjust: exact; print-color-adjust: exact; }`}</style>
      <div
        className={`sheet relative mx-auto flex flex-col overflow-hidden bg-white text-black shadow ${a5 ? "min-h-[210mm] w-[148mm] px-[9mm] pt-[8mm] pb-[6mm] text-[12.5px]" : "min-h-[297mm] w-[210mm] px-[12mm] pt-[10mm] pb-[8mm] text-[13px]"}`}
        dir="rtl"
      >
        {/* The faint mark behind the content, as on the guide's prescription. Images, not CSS
            backgrounds, so they print without the "background graphics" option. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/mark-petrol.png" alt="" width={347} height={400} className="pointer-events-none absolute top-1/2 left-1/2 w-[48%] -translate-x-1/2 -translate-y-[45%] opacity-[0.06]" />

        <header className="relative flex items-start justify-between gap-4 pb-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-horizontal-petrol.png" alt="مركز زاد — أخصائيون واستشاريون لطب الأسنان" width={838} height={240} className={a5 ? "h-[14mm] w-auto" : "h-[17mm] w-auto"} />
          <div className="text-center text-[11px] leading-[1.45] font-bold">
            {doctor ? (
              <>
                <div className="text-[13px]">الدكتور</div>
                <div className="text-[14px]">{doctor.name.replace(/^د\.\s*/, "")}</div>
                {doctor.credentials?.split("\n").filter(Boolean).map((line) => <div key={line}>{line}</div>)}
              </>
            ) : (
              <div className="pt-3 text-[13px]">{branchName ?? (b ? `فرع ${name(b)}` : "")}</div>
            )}
          </div>
        </header>
        <div className="relative h-[1.5px]" style={{ background: GOLD }} />

        {patient && (
          <div className="relative mt-2 flex flex-wrap items-baseline gap-x-6 gap-y-1 text-[12px]">
            <span>
              <b style={{ color: LABEL }}>{t("letterhead.name")}</b> {patient.name}
            </span>
            {patient.age != null && (
              <span>
                <b style={{ color: LABEL }}>{t("letterhead.age")}</b> {t("common.years", { count: patient.age })}
              </span>
            )}
            {date && (
              <span>
                <b style={{ color: LABEL }}>{t("letterhead.date")}</b> {date}
              </span>
            )}
          </div>
        )}

        <div className="relative mt-3 flex-1">{children}</div>

        <footer className="relative mt-6 text-[10.5px]">
          <div className="mb-1.5 text-center text-[13px] font-bold">لراحتكم الحجز بموعد مسبق</div>
          <div className="mb-2 h-[1.5px]" style={{ background: GOLD }} />
          <div className="flex items-end justify-between gap-3">
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-1 font-bold" dir="ltr">
                {b?.phone && (
                  <span className="inline-flex items-center gap-1.5">
                    <Phone className="size-3.5" aria-hidden />
                    {spaced(b.phone)}
                  </span>
                )}
                {b?.whatsapp && (
                  <span className="inline-flex items-center gap-1.5">
                    <WhatsAppIcon className="size-4" />
                    {spaced(b.whatsapp)}
                  </span>
                )}
              </div>
              {b?.address && (
                <div className="inline-flex items-start gap-1.5 font-bold">
                  <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  {b.address}
                </div>
              )}
            </div>
            <SiteQr />
          </div>
        </footer>

        <div className="no-print relative mt-6 flex justify-center">
          <Button onClick={() => window.print()}>
            <Printer className="size-4" />
            {t("common.print")}
          </Button>
        </div>
      </div>
    </main>
  );
}
