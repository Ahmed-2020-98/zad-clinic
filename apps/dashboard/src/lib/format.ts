/**
 * Every screen shows clinic time, wherever the browser is: the owner checking from Riyadh sees
 * the 10:00 appointment at 10:00, like the patient's WhatsApp reminder says.
 */
export const CLINIC_TZ = "Africa/Cairo";

const intlLocale = (locale: string) => (locale === "ar" ? "ar-EG" : "en-GB");

export function formatTime(value: string | null | undefined, locale: string) {
  if (!value) return "—";
  return new Date(value).toLocaleTimeString(intlLocale(locale), { hour: "numeric", minute: "2-digit", timeZone: CLINIC_TZ });
}

export function formatDate(value: string | null | undefined, locale: string) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString(intlLocale(locale), { day: "numeric", month: "short", year: "numeric", timeZone: CLINIC_TZ });
}

export function formatDateTime(value: string | Date, locale: string, options: Intl.DateTimeFormatOptions = { dateStyle: "short", timeStyle: "short" }) {
  return new Date(value).toLocaleString(intlLocale(locale), { ...options, timeZone: CLINIC_TZ });
}

/** Minutes since clinic midnight, for placing an appointment on the day grid. */
export function clinicMinutes(value: string) {
  const parts = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: CLINIC_TZ }).formatToParts(new Date(value));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return get("hour") * 60 + get("minute");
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

/** The clinic's calendar day "YYYY-MM-DD" at this instant. */
export function isoDate(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: CLINIC_TZ }).format(date);
}

/** Calendar arithmetic on "YYYY-MM-DD", independent of any time zone. */
export function addDays(day: string, days: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** First day of the next clinic month, "YYYY-MM-01". */
export function nextMonthStart() {
  const d = new Date(`${isoMonth()}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString().slice(0, 10);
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

/** Current clinic month as "YYYY-MM". */
export function isoMonth(date = new Date()) {
  return isoDate(date).slice(0, 7);
}

export function formatMonth(month: string, locale: string) {
  return new Date(`${month}-15T12:00:00Z`).toLocaleDateString(intlLocale(locale), { month: "long", year: "numeric", timeZone: CLINIC_TZ });
}

/** Basis points → "20%". */
export function formatPercent(bp: number | null | undefined) {
  return bp == null ? "—" : `${(bp / 100).toLocaleString("en", { maximumFractionDigits: 2 })}%`;
}

/** Stock quantities can be fractional (0.25 syringe). */
export function formatQty(n: number | null | undefined, locale: string) {
  return (n ?? 0).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", { maximumFractionDigits: 2 });
}
