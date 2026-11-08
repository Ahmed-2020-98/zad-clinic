"use client";

import { ArrowUpLeft, Loader2 } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { branches, services } from "@/content/site";
import { Sparkle } from "./mark";

type State = "idle" | "sending" | "sent" | "error";

const field =
  "h-12 w-full rounded-xl border border-ink/15 bg-white/70 px-4 text-[15px] text-ink placeholder:text-ink/35 transition-colors focus:border-petrol focus:bg-white focus:outline-none focus:ring-4 focus:ring-petrol/10 aria-[invalid=true]:border-red-600";

function Label({ children, hint, error }: { children: ReactNode; hint?: string; error?: string }) {
  return (
    <span className="mb-2 flex items-baseline justify-between text-sm">
      <span className="font-semibold text-petrol">
        {children} {hint && <span className="font-normal text-ink/45">{hint}</span>}
      </span>
      {error && <span className="text-xs text-red-700">{error}</span>}
    </span>
  );
}

/** Pill choices built on real radio inputs, so keyboard and screen readers work as usual. */
function Pills({ name, options, defaultValue }: { name: string; options: { value: string; label: string }[]; defaultValue: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <label key={o.value} className="cursor-pointer">
          <input type="radio" name={name} value={o.value} defaultChecked={o.value === defaultValue} className="peer sr-only" />
          <span className="inline-block rounded-full border border-ink/15 bg-white/60 px-4 py-2 text-sm transition-colors hover:border-petrol/50 peer-checked:border-petrol peer-checked:bg-petrol peer-checked:text-white peer-focus-visible:ring-4 peer-focus-visible:ring-petrol/20">
            {o.label}
          </span>
        </label>
      ))}
    </div>
  );
}

export function BookingForm() {
  const [state, setState] = useState<State>("idle");
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    setState("sending");
    setErrors({});
    try {
      const res = await fetch("/api/public/booking-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(Object.fromEntries(Object.entries(data).filter(([, v]) => v !== ""))),
      });
      if (res.status === 422) {
        const body = await res.json();
        const fields = Object.keys(body.errors ?? {});
        setErrors({
          ...(fields.includes("name") && { name: "اكتب اسمك" }),
          ...(fields.includes("phone") && { phone: "رقم الموبايل غير صحيح" }),
          ...(fields.includes("preferred_date") && { preferred_date: "اختر تاريخًا من النهارده أو بعده" }),
        });
        return setState("idle");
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
        <p className="font-display text-3xl font-bold text-petrol">وصلنا طلبك</p>
        <p className="mt-3 max-w-xs leading-relaxed text-ink/65">فريق الاستقبال هيتصل بيك قريب يأكد الموعد.</p>
        <button className="mt-8 text-sm font-semibold text-petrol underline underline-offset-4" onClick={() => setState("idle")}>
          طلب حجز تاني
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-6" noValidate>
      <div className="grid gap-6 sm:grid-cols-2">
        <label>
          <Label error={errors.name}>الاسم</Label>
          <input name="name" required maxLength={120} className={field} autoComplete="name" aria-invalid={!!errors.name} />
        </label>
        <label>
          <Label error={errors.phone}>رقم الموبايل</Label>
          <input name="phone" required inputMode="tel" dir="ltr" className={`${field} text-end`} autoComplete="tel" placeholder="01xxxxxxxxx" aria-invalid={!!errors.phone} />
        </label>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-petrol">الفرع</legend>
        <Pills name="branch_code" defaultValue="" options={[{ value: "", label: "أي فرع" }, ...branches.map((b) => ({ value: b.code, label: b.name }))]} />
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-petrol">محتاج إيه؟</legend>
        <Pills name="service" defaultValue="" options={[{ value: "", label: "كشف عام" }, ...services.map((s) => ({ value: s.title, label: s.title }))]} />
      </fieldset>

      <div className="grid gap-6 sm:grid-cols-2">
        <label>
          <Label hint="(اختياري)" error={errors.preferred_date}>
            اليوم المناسب
          </Label>
          <input name="preferred_date" type="date" className={field} dir="ltr" aria-invalid={!!errors.preferred_date} />
        </label>
        <label>
          <Label hint="(اختياري)">ملاحظة</Label>
          <input name="message" maxLength={1000} className={field} placeholder="مثلاً: عندي ألم في ضرس" />
        </label>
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
            <Loader2 className="size-5 animate-spin" /> جاري الإرسال
          </>
        ) : (
          <>
            ابعت طلب الحجز
            <ArrowUpLeft className="size-4 transition-transform group-hover:-translate-x-0.5 group-hover:-translate-y-0.5" />
          </>
        )}
      </button>
    </form>
  );
}
