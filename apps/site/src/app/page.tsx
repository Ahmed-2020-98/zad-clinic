import { ArrowUpLeft, MapPin, Phone } from "lucide-react";
import type { CSSProperties } from "react";
import { BookingForm } from "@/components/booking-form";
import { Sparkle, Wordmark, ZadMark } from "@/components/mark";
import { MobileBookBar } from "@/components/mobile-book-bar";
import { MotionToggle } from "@/components/motion-toggle";
import { branches, services, steps, testimonials } from "@/content/site";

const delay = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

function Header() {
  return (
    <header className="on-dark absolute inset-x-0 top-0 z-30">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 lg:px-10">
        <a href="#top" aria-label="مركز زاد">
          <Wordmark light />
        </a>
        <nav className="hidden items-center gap-4 text-sm text-white/75 md:flex">
          <a href="#services" className="rounded-md px-3 py-2.5 transition-colors hover:text-gold">
            خدماتنا
          </a>
          <a href="#file" className="rounded-md px-3 py-2.5 transition-colors hover:text-gold">
            ملفك الطبي
          </a>
          <a href="#branches" className="rounded-md px-3 py-2.5 transition-colors hover:text-gold">
            فروعنا
          </a>
        </nav>
        <a
          href="#book"
          className="rounded-full border border-gold/60 px-5 py-2.5 text-sm font-semibold text-gold transition-colors hover:bg-gold hover:text-petrol-deep"
        >
          احجز موعد
        </a>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section id="top" className="on-dark grain relative overflow-hidden bg-petrol-deep text-white">
      {/* Soft light from the gold corner. */}
      <div className="pointer-events-none absolute -end-40 -top-40 size-[38rem] rounded-full bg-gold/15 blur-[120px]" aria-hidden />
      <div className="pointer-events-none absolute -bottom-56 start-1/3 size-[30rem] rounded-full bg-[#2b8494]/30 blur-[120px]" aria-hidden />

      <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-5 pb-20 pt-32 lg:grid-cols-[1.15fr_0.85fr] lg:px-10 lg:pb-28 lg:pt-40">
        <div>
          <p className="load-in mb-7 inline-flex items-center gap-2 text-sm text-gold" style={delay(80)}>
            <Sparkle className="size-3.5" />
            مركز زاد لطب الأسنان · منية النصر والمنصورة
          </p>
          <h1 className="load-in-lcp font-display text-[clamp(2.9rem,7vw,5.6rem)] font-bold leading-[1.15]" style={delay(180)}>
            ابتسامة
            <br />
            <span className="relative inline-block text-gold">
              بتلمع
              <Sparkle className="twinkle absolute -end-9 -top-3 size-7 text-gold" />
            </span>{" "}
            من أول زيارة
          </h1>
          <p className="load-in mt-7 max-w-xl text-lg leading-relaxed text-white/75" style={delay(320)}>
            سبع عيادات في فرعين، وفريق لكل تخصص، وملف طبي رقمي واحد بيتابع حالتك من أول كشف لحد آخر متابعة.
          </p>
          <div className="load-in mt-10 flex flex-wrap items-center gap-4" style={delay(440)}>
            <a href="#book" className="group inline-flex items-center gap-2 rounded-full bg-gold px-7 py-3.5 font-semibold text-petrol-deep transition-transform hover:-translate-y-0.5">
              احجز موعدك
              <ArrowUpLeft className="size-4 transition-transform group-hover:-translate-x-0.5 group-hover:-translate-y-0.5" />
            </a>
            <a href="#services" className="rounded-full px-5 py-3.5 font-medium text-white/80 underline-offset-8 hover:text-white hover:underline">
              شوف خدماتنا
            </a>
          </div>

          <dl className="load-in mt-14 grid max-w-lg grid-cols-3 divide-x divide-white/15 border-t border-white/15 pt-6" style={delay(560)}>
            {[
              ["٢", "فرع"],
              ["٧", "عيادات"],
              ["١", "ملف لكل مريض"],
            ].map(([n, label]) => (
              <div key={label} className="px-4 first:ps-0">
                <dt className="sr-only">{label}</dt>
                <dd className="font-display text-4xl font-bold text-gold">{n}</dd>
                <dd className="mt-1 text-sm text-white/65">{label}</dd>
              </div>
            ))}
          </dl>
        </div>

        {/* The arch window: logo mark, twinkles and floating service tags. */}
        <div className="load-in relative mx-auto w-full max-w-md" style={delay(260)}>
          <div className="arch grain relative aspect-[4/5] overflow-hidden border border-white/10 bg-gradient-to-b from-petrol to-petrol-deep">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(255,195,82,0.22),transparent_60%)]" aria-hidden />
            <ZadMark className="absolute inset-x-0 top-[22%] mx-auto h-[48%] w-auto text-gold drop-shadow-[0_20px_40px_rgba(0,0,0,0.35)]" sparkleClassName="twinkle" />
            {[
              { cls: "top-[16%] start-[14%] size-4", d: 0 },
              { cls: "top-[30%] end-[12%] size-3", d: 900 },
              { cls: "bottom-[24%] start-[20%] size-2.5", d: 1600 },
              { cls: "bottom-[16%] end-[24%] size-5", d: 400 },
            ].map((s, i) => (
              <Sparkle key={i} className={`twinkle absolute text-gold/80 ${s.cls}`} style={delay(s.d)} />
            ))}
          </div>

          <span className="float absolute start-1 sm:-start-6 top-[18%] rounded-full bg-paper px-4 py-2 text-sm font-semibold text-petrol shadow-xl [--tilt:-6deg]">
            تقويم
          </span>
          <span className="float absolute end-1 sm:-end-4 top-[46%] rounded-full bg-gold px-4 py-2 text-sm font-semibold text-petrol-deep shadow-xl [--tilt:5deg]" style={delay(1200)}>
            زراعة
          </span>
          <span className="float absolute start-2 sm:-start-2 bottom-[12%] rounded-full border border-white/20 bg-white/10 px-4 py-2 text-sm font-semibold text-white shadow-xl backdrop-blur [--tilt:-3deg]" style={delay(2200)}>
            تجميل الابتسامة
          </span>
        </div>
      </div>
    </section>
  );
}

function Ribbon() {
  const items = [...services.map((s) => s.title), "أشعة بانوراما و CBCT", "ملف طبي رقمي"];
  const row = (
    <div className="flex shrink-0 items-center gap-10 pe-10">
      {items.map((t) => (
        <span key={t} className="flex items-center gap-10 whitespace-nowrap font-display text-2xl font-semibold" dir="rtl">
          {t}
          <Sparkle className="size-4 text-petrol-deep/70" />
        </span>
      ))}
    </div>
  );
  return (
    <div className="on-light relative flex items-center bg-gold text-petrol-deep">
      <div className="min-w-0 flex-1 overflow-hidden py-5" aria-hidden dir="ltr">
        <div className="marquee flex w-max">
          {row}
          {row}
        </div>
      </div>
      <div className="relative z-10 bg-gold px-3">
        <MotionToggle />
      </div>
    </div>
  );
}

function Services() {
  return (
    <section id="services" className="mx-auto grid max-w-7xl scroll-mt-10 gap-12 px-5 py-24 lg:grid-cols-[0.8fr_1.2fr] lg:px-10 lg:py-32">
      <div className="lg:sticky lg:top-12 lg:self-start">
        <p className="mb-4 flex items-center gap-2 text-sm font-semibold text-gold-ink">
          <Sparkle className="size-3.5" /> خدماتنا
        </p>
        <h2 className="font-display text-4xl font-bold leading-snug text-petrol md:text-5xl">
          كل اللي <span className="ink-underline">ابتسامتك</span> محتاجاه، تحت سقف واحد
        </h2>
        <p className="mt-6 max-w-sm leading-relaxed text-ink/70">من أول كشف وأشعة، لحد آخر تركيبة. كل تخصص له طبيبه، وكل حالة لها خطة مكتوبة.</p>
      </div>

      <ol className="border-t border-ink/15">
        {services.map((s, i) => (
          <li key={s.title} className="reveal group border-b border-ink/15">
            <a href="#book" className="grid grid-cols-[4.5rem_1fr_auto] items-start gap-4 py-7 transition-colors md:grid-cols-[6rem_1fr_auto]">
              <span className="numeral font-display text-5xl font-bold leading-none md:text-6xl" dir="ltr" aria-hidden>
                {String(i + 1).padStart(2, "0")}
              </span>
              <span>
                <span className="block font-display text-2xl font-semibold text-petrol transition-colors group-hover:text-gold-ink">{s.title}</span>
                <span className="mt-2 block max-w-lg leading-relaxed text-ink/70">{s.body}</span>
              </span>
              <ArrowUpLeft className="mt-2 size-5 text-gold-ink opacity-0 transition-all group-hover:-translate-x-1 group-hover:opacity-100" aria-hidden />
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}

function OneFile() {
  return (
    <section id="file" className="scroll-mt-10 bg-paper-deep">
      <div className="mx-auto grid max-w-7xl items-center gap-14 px-5 py-24 lg:grid-cols-2 lg:px-10 lg:py-28">
        <div className="reveal">
          <p className="mb-4 flex items-center gap-2 text-sm font-semibold text-gold-ink">
            <Sparkle className="size-3.5" /> ملفك الطبي
          </p>
          <h2 className="font-display text-4xl font-bold leading-snug text-petrol md:text-5xl">ملف واحد، يتابعك في الفرعين</h2>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-ink/70">
            الأشعة وصور قبل وبعد والروشتات وتاريخك الطبي محفوظين في ملف رقمي واحد. لو زرت منية النصر النهارده والمنصورة بعد شهر، طبيبك هيلاقي كل حاجة قدامه.
          </p>
          <ul className="mt-8 space-y-3 text-ink/80">
            {["ملفاتك الطبية محفوظة ولا بتتمسح", "تنبيه الحساسية قدام الطبيب قبل أي إجراء", "خطة علاج مكتوبة تقدر ترجع لها"].map((t) => (
              <li key={t} className="flex items-center gap-3">
                <Sparkle className="size-3.5 shrink-0 text-gold-600" />
                {t}
              </li>
            ))}
          </ul>
        </div>

        {/* Two branches joined by a flowing line through one patient file. */}
        <div className="reveal relative mx-auto w-full max-w-lg">
          <svg viewBox="0 0 400 260" className="w-full" aria-hidden>
            <path d="M60 200 C 120 40, 280 40, 340 200" fill="none" stroke="var(--zad-petrol)" strokeWidth="2" className="dash-flow" opacity="0.5" />
          </svg>
          {[
            { name: "منية النصر", pos: "start-0" },
            { name: "المنصورة", pos: "end-0" },
          ].map((b) => (
            <div key={b.name} className={`absolute bottom-0 ${b.pos} flex w-32 flex-col items-center gap-2`}>
              <span className="grid size-14 place-items-center rounded-2xl bg-petrol text-gold shadow-lg">
                <MapPin className="size-6" />
              </span>
              <span className="text-sm font-semibold text-petrol">{b.name}</span>
            </div>
          ))}
          <div className="float absolute inset-x-0 top-[6%] mx-auto w-56 rounded-2xl border border-ink/10 bg-paper p-4 shadow-2xl [--tilt:-2deg]">
            <div className="mb-3 flex items-center justify-between">
              <span className="font-display text-sm font-bold text-petrol">ملف المريض</span>
              <span className="rounded-full bg-petrol/10 px-2 py-0.5 font-mono text-[10px] text-petrol" dir="ltr">
                Z000124
              </span>
            </div>
            {[
              ["أشعة بانوراما", "w-3/4"],
              ["خطة العلاج", "w-1/2"],
              ["الروشتات", "w-2/3"],
            ].map(([label, w]) => (
              <div key={label} className="mb-2 last:mb-0">
                <div className="text-[11px] text-ink/70">{label}</div>
                <div className={`mt-1 h-1.5 rounded-full bg-gold/70 ${w}`} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function Journey() {
  return (
    <section className="mx-auto max-w-7xl px-5 py-24 lg:px-10 lg:py-28">
      <h2 className="reveal mb-14 text-center font-display text-4xl font-bold text-petrol md:text-5xl">رحلتك معانا في أربع خطوات</h2>
      <ol className="relative grid gap-10 md:grid-cols-4 md:gap-6">
        <span className="absolute inset-x-[12%] top-6 hidden h-px bg-[repeating-linear-gradient(to_left,var(--zad-gold-600)_0_8px,transparent_8px_16px)] md:block" aria-hidden />
        {steps.map((s, i) => (
          <li key={s.title} className="reveal relative flex flex-col items-center text-center">
            <span className="relative z-10 grid size-12 place-items-center rounded-full bg-petrol font-display text-lg font-bold text-gold ring-8 ring-paper">{i + 1}</span>
            <h3 className="mt-5 font-display text-2xl font-bold text-petrol">{s.title}</h3>
            <p className="mt-2 max-w-[16rem] leading-relaxed text-ink/70">{s.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Testimonials() {
  if (testimonials.length === 0) return null;
  return (
    <section className="mx-auto max-w-7xl px-5 pb-24 lg:px-10 lg:pb-28">
      <h2 className="reveal mb-10 font-display text-4xl font-bold text-petrol md:text-5xl">قالوا عن زاد</h2>
      <ul className="grid gap-6 md:grid-cols-3">
        {testimonials.map((t) => (
          <li key={t.name} className="reveal rounded-3xl border border-ink/10 bg-paper-deep p-7">
            <blockquote className="leading-relaxed text-ink/80">«{t.quote}»</blockquote>
            <p className="mt-5 font-semibold text-petrol">{t.name}</p>
            {t.source && <p className="text-sm text-ink/70">{t.source}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Book() {
  return (
    <section id="book" className="on-dark grain relative scroll-mt-6 overflow-hidden bg-petrol-deep text-white">
      <ZadMark className="pointer-events-none absolute -bottom-24 -start-20 h-[34rem] w-auto text-white/[0.04]" />
      <div className="relative mx-auto grid max-w-7xl gap-12 px-5 py-24 lg:grid-cols-[0.9fr_1.1fr] lg:px-10 lg:py-28">
        <div className="reveal">
          <p className="mb-4 flex items-center gap-2 text-sm font-semibold text-gold">
            <Sparkle className="size-3.5" /> احجز موعدك
          </p>
          <h2 className="font-display text-4xl font-bold leading-snug md:text-5xl">
            سيب بياناتك،
            <br />
            <span className="text-gold">واحنا نكلمك</span>
          </h2>
          <p className="mt-6 max-w-md text-lg leading-relaxed text-white/70">فريق الاستقبال هيتواصل معاك يأكد الموعد والفرع والطبيب المناسب لحالتك.</p>
        </div>
        <div className="on-light reveal rounded-[2rem] bg-paper p-6 text-ink shadow-2xl md:p-10">
          <BookingForm />
        </div>
      </div>
    </section>
  );
}

function Branches() {
  return (
    <section id="branches" className="mx-auto max-w-7xl scroll-mt-10 px-5 py-24 lg:px-10 lg:py-28">
      <div className="mb-12 flex flex-wrap items-end justify-between gap-4">
        <h2 className="font-display text-4xl font-bold text-petrol md:text-5xl">فروعنا</h2>
        <p className="text-ink/70">نفس الفريق ونفس الملف، في المكان الأقرب ليك.</p>
      </div>
      <ul className="grid gap-6 md:grid-cols-2">
        {branches.map((b, i) => (
          <li key={b.code} className="reveal arch relative overflow-hidden border border-ink/10 bg-paper-deep px-8 pb-10 pt-24 text-center">
            <Sparkle className="twinkle absolute inset-x-0 top-10 mx-auto size-6 text-gold-600" style={delay(i * 700)} />
            <p className="text-sm text-ink/70">فرع</p>
            <h3 className="mt-1 font-display text-4xl font-bold text-petrol">{b.name}</h3>
            <div className="mt-6 flex flex-col items-center gap-2 text-ink/75">
              {b.address && (
                <p className="flex items-center gap-2">
                  <MapPin className="size-4 text-gold-ink" aria-hidden />
                  {b.address}
                </p>
              )}
              {b.phone && (
                <a href={`tel:${b.phone}`} className="flex items-center gap-2 hover:text-petrol" dir="ltr">
                  <Phone className="size-4 text-gold-ink" aria-hidden />
                  {b.phone}
                </a>
              )}
            </div>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <a href="#book" className="rounded-full bg-petrol px-6 py-2.5 text-sm font-semibold text-white hover:bg-petrol-deep">
                احجز في {b.name}
              </a>
              {b.mapsUrl && (
                <a href={b.mapsUrl} target="_blank" rel="noopener" className="rounded-full border border-petrol/30 px-6 py-2.5 text-sm font-semibold text-petrol hover:bg-petrol/5">
                  الموقع على الخريطة
                </a>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Footer() {
  return (
    <footer className="on-dark grain relative overflow-hidden bg-petrol-deep text-white/60">
      <div className="mx-auto flex max-w-7xl flex-col gap-10 px-5 py-14 lg:px-10">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <Wordmark light />
          <a href="#book" className="rounded-full bg-gold px-6 py-2.5 text-sm font-semibold text-petrol-deep">
            احجز موعدك
          </a>
        </div>
        <p className="select-none font-display text-[clamp(4rem,16vw,12rem)] font-bold leading-none text-white/[0.06]" aria-hidden>
          زاد
        </p>
        <p className="text-xs">© مركز زاد لطب الأسنان · منية النصر والمنصورة</p>
      </div>
    </footer>
  );
}

export default function Home() {
  return (
    <>
      <Header />
      <main>
        <Hero />
        <Ribbon />
        <Services />
        <OneFile />
        <Journey />
        <Testimonials />
        <Book />
        <Branches />
      </main>
      <Footer />
      <MobileBookBar />
    </>
  );
}
