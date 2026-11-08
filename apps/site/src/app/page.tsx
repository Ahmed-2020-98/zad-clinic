import { CalendarCheck, MapPin, Phone, ShieldCheck, Sparkles, Stethoscope } from "lucide-react";
import { BookingForm } from "@/components/booking-form";
import { branches, services, steps } from "@/content/site";

function Mark({ className = "size-10" }: { className?: string }) {
  return (
    <span className={`grid place-items-center rounded-xl bg-gold font-bold text-petrol ${className}`} aria-hidden>
      Z
    </span>
  );
}

export default function Home() {
  return (
    <>
      <header className="sticky top-0 z-20 border-b border-white/10 bg-petrol/95 text-white backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <a href="#" className="flex items-center gap-2">
            <Mark className="size-9 text-lg" />
            <span className="leading-tight">
              <span className="block font-bold">مركز زاد</span>
              <span className="block text-[11px] tracking-wide text-white/70">ZAD DENTAL</span>
            </span>
          </a>
          <nav className="hidden gap-6 text-sm text-white/80 sm:flex">
            <a href="#services" className="hover:text-white">
              خدماتنا
            </a>
            <a href="#branches" className="hover:text-white">
              فروعنا
            </a>
          </nav>
          <a href="#book" className="rounded-xl bg-gold px-4 py-2 text-sm font-semibold text-petrol hover:opacity-90">
            احجز موعد
          </a>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden bg-petrol text-white">
          <div className="absolute -start-24 -top-24 size-96 rounded-full bg-gold/10 blur-3xl" aria-hidden />
          <div className="relative mx-auto grid max-w-6xl gap-10 px-4 py-16 md:grid-cols-2 md:py-24">
            <div className="flex flex-col justify-center gap-6">
              <p className="inline-flex w-fit items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs">
                <Sparkles className="size-3.5 text-gold" />
                منية النصر · المنصورة
              </p>
              <h1 className="text-4xl font-bold leading-tight md:text-5xl">
                ابتسامتك في <span className="text-gold">أيدٍ أمينة</span>
              </h1>
              <p className="max-w-md text-lg text-white/80">
                مركز زاد لطب الأسنان: سبع عيادات في فرعين، وملف طبي رقمي واحد يتابع حالتك من أول زيارة لآخر متابعة.
              </p>
              <div className="flex flex-wrap gap-3">
                <a href="#book" className="rounded-xl bg-gold px-6 py-3 font-semibold text-petrol hover:opacity-90">
                  احجز موعدك الآن
                </a>
                <a href="#services" className="rounded-xl border border-white/30 px-6 py-3 font-semibold hover:bg-white/10">
                  تعرّف على خدماتنا
                </a>
              </div>
            </div>
            <ul className="grid content-center gap-4 sm:grid-cols-2">
              {[
                { icon: Stethoscope, title: "أطباء متخصصون", body: "لكل تخصص طبيبه" },
                { icon: ShieldCheck, title: "تعقيم صارم", body: "أدوات معقمة لكل مريض" },
                { icon: CalendarCheck, title: "مواعيد منظمة", body: "تأكيد وتذكير قبل موعدك" },
                { icon: Sparkles, title: "خطة واضحة", body: "تعرف خطوات علاجك وتكلفتها" },
              ].map(({ icon: Icon, title, body }) => (
                <li key={title} className="rounded-2xl border border-white/10 bg-white/5 p-5">
                  <Icon className="mb-3 size-6 text-gold" />
                  <p className="font-semibold">{title}</p>
                  <p className="text-sm text-white/70">{body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="services" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16">
          <h2 className="mb-2 text-3xl font-bold">خدماتنا</h2>
          <p className="mb-8 text-muted">كل ما تحتاجه لصحة فمك وأسنانك في مكان واحد.</p>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {services.map((s) => (
              <li key={s.title} className="rounded-2xl border border-border bg-surface p-6 transition-shadow hover:shadow-md">
                <span className="mb-4 block h-1 w-10 rounded-full bg-gold" />
                <h3 className="mb-2 text-lg font-semibold">{s.title}</h3>
                <p className="text-sm text-muted">{s.body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="bg-surface-muted">
          <div className="mx-auto max-w-6xl px-4 py-16">
            <h2 className="mb-8 text-3xl font-bold">رحلتك معنا</h2>
            <ol className="grid gap-6 md:grid-cols-3">
              {steps.map((s, i) => (
                <li key={s.title} className="flex gap-4">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-petrol font-bold text-gold">{i + 1}</span>
                  <div>
                    <h3 className="font-semibold">{s.title}</h3>
                    <p className="text-sm text-muted">{s.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="book" className="mx-auto grid max-w-6xl scroll-mt-20 gap-10 px-4 py-16 md:grid-cols-[1fr_1.4fr]">
          <div>
            <h2 className="mb-3 text-3xl font-bold">احجز موعدك</h2>
            <p className="text-muted">اترك بياناتك وسيتواصل معك فريق الاستقبال لتأكيد الموعد المناسب لك.</p>
          </div>
          <div className="rounded-3xl border border-border bg-surface p-6 shadow-sm md:p-8">
            <BookingForm />
          </div>
        </section>

        <section id="branches" className="bg-petrol text-white">
          <div className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16">
            <h2 className="mb-8 text-3xl font-bold">فروعنا</h2>
            <ul className="grid gap-4 md:grid-cols-2">
              {branches.map((b) => (
                <li key={b.code} className="rounded-2xl border border-white/10 bg-white/5 p-6">
                  <h3 className="mb-3 text-xl font-semibold">{b.name}</h3>
                  {b.address && (
                    <p className="mb-2 flex items-center gap-2 text-sm text-white/80">
                      <MapPin className="size-4 text-gold" />
                      {b.address}
                    </p>
                  )}
                  {b.phone && (
                    <a href={`tel:${b.phone}`} className="mb-2 flex items-center gap-2 text-sm text-white/80" dir="ltr">
                      <Phone className="size-4 text-gold" />
                      {b.phone}
                    </a>
                  )}
                  {b.mapsUrl && (
                    <a href={b.mapsUrl} target="_blank" rel="noopener" className="mt-2 inline-block text-sm text-gold underline">
                      الموقع على الخريطة
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="border-t border-border py-6 text-center text-xs text-muted">© مركز زاد لطب الأسنان</footer>
    </>
  );
}
