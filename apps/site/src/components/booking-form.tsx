"use client";

import { useState, type FormEvent } from "react";
import { branches, services } from "@/content/site";

type State = "idle" | "sending" | "sent" | "error";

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
        setErrors(Object.fromEntries(Object.entries(body.errors ?? {}).map(([k, v]) => [k, (v as string[])[0]])));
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
      <div role="status" className="rounded-2xl bg-success-soft p-8 text-center text-success">
        <p className="text-lg font-semibold">تم استلام طلبك</p>
        <p className="mt-2 text-sm">سيتواصل معك فريق الاستقبال قريبًا لتأكيد الموعد.</p>
        <button className="mt-4 text-sm underline" onClick={() => setState("idle")}>
          طلب حجز آخر
        </button>
      </div>
    );
  }

  const input = "h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30";

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium">الاسم</span>
        <input name="name" required maxLength={120} className={input} autoComplete="name" />
        {errors.name && <span className="text-xs text-danger">{errors.name}</span>}
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium">رقم الموبايل</span>
        <input name="phone" required inputMode="tel" dir="ltr" className={input} autoComplete="tel" placeholder="01xxxxxxxxx" />
        {errors.phone && <span className="text-xs text-danger">رقم الموبايل غير صحيح</span>}
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium">الفرع</span>
        <select name="branch_code" className={input} defaultValue="">
          <option value="">أي فرع</option>
          {branches.map((b) => (
            <option key={b.code} value={b.code}>
              {b.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium">الخدمة</span>
        <select name="service" className={input} defaultValue="">
          <option value="">كشف عام</option>
          {services.map((s) => (
            <option key={s.title}>{s.title}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1.5 text-sm sm:col-span-2">
        <span className="font-medium">
          اليوم المناسب لك <span className="text-muted">(اختياري)</span>
        </span>
        <input name="preferred_date" type="date" className={input} dir="ltr" />
        {errors.preferred_date && <span className="text-xs text-danger">اختر تاريخًا من اليوم أو بعده</span>}
      </label>
      <label className="flex flex-col gap-1.5 text-sm sm:col-span-2">
        <span className="font-medium">
          رسالة <span className="text-muted">(اختياري)</span>
        </span>
        <textarea name="message" maxLength={1000} rows={3} className={`${input} h-auto py-2`} />
      </label>
      {/* Honeypot: hidden from people, filled by bots. */}
      <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      {state === "error" && <p className="text-sm text-danger sm:col-span-2">تعذر إرسال الطلب، حاول مرة أخرى.</p>}
      <button
        type="submit"
        disabled={state === "sending"}
        className="h-12 rounded-xl bg-accent font-semibold text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-60 sm:col-span-2"
      >
        {state === "sending" ? "جارٍ الإرسال…" : "أرسل طلب الحجز"}
      </button>
    </form>
  );
}
