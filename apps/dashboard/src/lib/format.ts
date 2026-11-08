export function formatTime(value: string | null | undefined, locale: string) {
  if (!value) return "—";
  return new Date(value).toLocaleTimeString(locale === "ar" ? "ar-EG" : "en-GB", { hour: "numeric", minute: "2-digit" });
}

export function formatDate(value: string | null | undefined, locale: string) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString(locale === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function formatDuration(seconds: number | null | undefined) {
  if (seconds == null) return null;
  return Math.max(0, Math.round(seconds / 60));
}

export function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

/** Local "YYYY-MM-DD" for a Date (not UTC). */
export function isoDate(date = new Date()) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Money arrives in piasters (ADR 0005). */
export function formatMoney(piasters: number | null | undefined, locale: string) {
  const egp = (piasters ?? 0) / 100;
  const text = egp.toLocaleString(locale === "ar" ? "ar-EG" : "en-EG", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return locale === "ar" ? `${text} ج.م` : `EGP ${text}`;
}

/** "1500.5" (EGP typed by a person) → 150050 piasters; null if not a positive amount. */
export function toPiasters(value: FormDataEntryValue | string | null): number | null {
  const n = Number(String(value ?? "").replace(/[,\s]/g, "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
}

/** Running balance for people: positive = owed, negative = prepaid credit (shown without a minus sign). */
export function formatBalance(piasters: number | null | undefined, locale: string) {
  const n = piasters ?? 0;
  if (n >= 0) return formatMoney(n, locale);
  return `${formatMoney(-n, locale)} ${locale === "ar" ? "مقدم" : "prepaid"}`;
}

/** Current month as "YYYY-MM" (local time). */
export function isoMonth(date = new Date()) {
  return isoDate(date).slice(0, 7);
}

export function formatMonth(month: string, locale: string) {
  return new Date(`${month}-01T00:00`).toLocaleDateString(locale === "ar" ? "ar-EG" : "en-GB", { month: "long", year: "numeric" });
}

/** Basis points → "20%". */
export function formatPercent(bp: number | null | undefined) {
  return bp == null ? "—" : `${(bp / 100).toLocaleString("en", { maximumFractionDigits: 2 })}%`;
}

/** Stock quantities can be fractional (0.25 syringe). */
export function formatQty(n: number | null | undefined, locale: string) {
  return (n ?? 0).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", { maximumFractionDigits: 2 });
}
