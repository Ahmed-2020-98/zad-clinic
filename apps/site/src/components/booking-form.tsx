"use client";

import { ArrowUpLeft, Loader2 } from "lucide-react";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { branches, services } from "@/content/site";
import { Sparkle } from "./mark";

type State = "idle" | "sending" | "sent" | "error";
type Errors = Partial<Record<"name" | "phone" | "preferred_date", string>>;

const PHONE = /^\+?[0-9]{8,15}$/;
const MESSAGES: Required<Errors> = {
  name: "اكتب اسمك",
  phone: "اكتب رقم موبايل صحيح، مثلاً 01012345678",
  preferred_date: "اختر تاريخًا من النهارده أو بعده",
};

const field =
  "h-12 w-full rounded-xl border border-ink/15 bg-white/70 px-4 text-[15px] text-ink placeholder:text-ink/65 transition-colors focus:border-petrol focus:bg-white focus:outline-none focus:ring-4 focus:ring-petrol/15 aria-[invalid=true]:border-red-700";

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Label above, error below the input and tied to it with aria-describedby. */
function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-semibold text-petrol">
        {label} {hint && <span className="font-normal text-ink/70">{hint}</span>}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-sm text-red-800">
          {error}
        </p>
      )}
    </div>
  );
}

/** Pill choices built on real radio inputs, so keyboard and screen readers work as usual. */
function Pills({ name, options, defaultValue }: { name: string; options: { value: string; label: string }[]; defaultValue: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <label key={o.value}>
          <input type="radio" name={name} value={o.value} defaultChecked={o.value === defaultValue} className="peer sr-only" />
          <span className="inline-flex min-h-11 items-center rounded-full border border-ink/20 bg-white/60 px-4 text-sm transition-colors hover:border-petrol/60 peer-checked:border-petrol peer-checked:bg-petrol peer-checked:text-white peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-petrol">
            {o.label}
          </span>
        </label>
      ))}
    </div>
  );
}

/** `defaultService` preselects a service, e.g. on that service's own page. */
export function BookingForm({ defaultService = "" }: { defaultService?: string }) {
  const [state, setState] = useState<State>("idle");
  const [errors, setErrors] = useState<Errors>({});
  const formRef = useRef<HTMLFormElement>(null);

  /** Shows the errors and moves keyboard focus to the first invalid field. */
  function fail(next: Errors) {
    setErrors(next);
    setState("idle");
    const first = (["name", "phone", "preferred_date"] as const).find((k) => next[k]);
    // The inputs are always rendered, so focus can move right away.
    if (first) formRef.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries()) as Record<string, string>;

    const local: Errors = {};
    if (!data.name?.trim()) local.name = MESSAGES.name;
    if (!PHONE.test((data.phone ?? "").replace(/[\s-]/g, ""))) local.phone = MESSAGES.phone;
    if (data.preferred_date && data.preferred_date < today()) local.preferred_date = MESSAGES.preferred_date;
    if (Object.keys(local).length) return fail(local);

    setState("sending");
    setErrors({});
    try {
      const res = await fetch("/api/public/booking-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== "")),
          phone: data.phone.replace(/[\s-]/g, ""),
        }),
      });
      if (res.status === 422) {
        const fields = Object.keys((await res.json()).errors ?? {});
        return fail(Object.fromEntries((["name", "phone", "preferred_date"] as const).filter((k) => fields.includes(k)).map((k) => [k, MESSAGES[k]])));
      }
      if (!res.ok) throw new Error(String(res.status));
      form.reset();
      setState("sent");
    } catch {
      setState("error");
    }
  }

  if (state === "sent") {
    return (
      <div role="status" className="flex flex-col items-center py-10 text-center">
        <span className="relative mb-6 grid size-20 place-items-center rounded-full bg-petrol text-gold">
          <Sparkle className="twinkle size-9" />
        </span>
        <p tabIndex={-1} ref={(el) => el?.focus()} className="font-display text-3xl font-bold text-petrol focus:outline-none">
          وصلنا طلبك
        </p>
        <p className="mt-3 max-w-xs leading-relaxed text-ink/70">فريق الاستقبال هيتصل بيك قريب يأكد الموعد.</p>
        <button className="mt-6 min-h-11 px-4 text-sm font-semibold text-petrol underline underline-offset-4" onClick={() => setState("idle")}>
          طلب حجز تاني
        </button>
      </div>
    );
  }

  const describedBy = (k: keyof Errors) => (errors[k] ? `bf-${k}-error` : undefined);

  return (
    <form ref={formRef} onSubmit={submit} className="grid gap-6" noValidate>
      <div className="grid gap-6 sm:grid-cols-2">
        <Field id="bf-name" label="الاسم" error={errors.name}>
          <input id="bf-name" name="name" required maxLength={120} className={field} autoComplete="name" aria-invalid={!!errors.name} aria-describedby={describedBy("name")} />
        </Field>
        <Field id="bf-phone" label="رقم الموبايل" error={errors.phone}>
          <input
            id="bf-phone"
            name="phone"
            type="tel"
            required
            inputMode="tel"
            dir="ltr"
            className={`${field} text-end`}
            autoComplete="tel"
            placeholder="01xxxxxxxxx"
            aria-invalid={!!errors.phone}
            aria-describedby={describedBy("phone")}
          />
        </Field>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-petrol">الفرع</legend>
        <Pills name="branch_code" defaultValue="" options={[{ value: "", label: "أي فرع" }, ...branches.map((b) => ({ value: b.code, label: b.name }))]} />
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-petrol">محتاج إيه؟</legend>
        <Pills name="service" defaultValue={defaultService} options={[{ value: "", label: "كشف عام" }, ...services.map((s) => ({ value: s.title, label: s.title }))]} />
      </fieldset>

      <div className="grid gap-6 sm:grid-cols-2">
        <Field id="bf-date" label="اليوم المناسب" hint="(اختياري)" error={errors.preferred_date}>
          <input
            id="bf-date"
            name="preferred_date"
            type="date"
            className={field}
            dir="ltr"
            onFocus={(e) => (e.currentTarget.min = today())}
            aria-invalid={!!errors.preferred_date}
            aria-describedby={describedBy("preferred_date")}
          />
        </Field>
        <Field id="bf-message" label="ملاحظة" hint="(اختياري)">
          <input id="bf-message" name="message" maxLength={1000} className={field} placeholder="مثلاً: عندي ألم في ضرس" />
        </Field>
      </div>

      {/* Honeypot: hidden from people, filled by bots. */}
      <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />

      {state === "error" && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
          ما قدرناش نبعت الطلب. جرّب تاني بعد شوية.
        </p>
      )}

      <button
        type="submit"
        disabled={state === "sending"}
        className="group flex h-14 items-center justify-center gap-2 rounded-full bg-petrol font-semibold text-gold transition-all hover:bg-petrol-deep hover:shadow-xl disabled:opacity-60"
      >
        {state === "sending" ? (
          <>
            <Loader2 className="size-5 animate-spin" aria-hidden /> جاري الإرسال
          </>
        ) : (
          <>
            ابعت طلب الحجز
            <ArrowUpLeft className="size-4 transition-transform group-hover:-translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
          </>
        )}
      </button>
    </form>
  );
}
